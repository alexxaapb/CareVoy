-- Resident transportation profiles + authorized family notifications.
-- Run once in the Supabase SQL editor. Safe to run twice.
--
-- Residents are NOT a new table: a facility-managed resident is a row in public.patients
-- (managed_by_hospital_id is set). Mobility reuses patients.default_mobility_needs.
-- Family notifications extend public.notifications and the existing ride status flow.

-- 1. Resident profile fields on the existing patients table ---------------------------------
alter table public.patients
  add column if not exists managed_by_hospital_id uuid references public.hospitals(id) on delete set null,
  add column if not exists vehicle_requirements text,
  add column if not exists preferred_nemt_partner_id uuid references public.nemt_partners(id) on delete set null,
  add column if not exists pickup_instructions text,
  add column if not exists transport_preferences text,
  add column if not exists companion_requirement text,
  add column if not exists escort_notes text;

alter table public.patients drop constraint if exists patients_vehicle_requirements_check;
alter table public.patients add constraint patients_vehicle_requirements_check
  check (vehicle_requirements is null or vehicle_requirements in ('standard', 'wheelchair_van', 'stretcher', 'any'));
alter table public.patients drop constraint if exists patients_companion_requirement_check;
alter table public.patients add constraint patients_companion_requirement_check
  check (companion_requirement is null or companion_requirement in ('none', 'companion_allowed', 'companion_required', 'escort_required'));

create index if not exists patients_managed_by_hospital_idx on public.patients (managed_by_hospital_id) where managed_by_hospital_id is not null;

-- 2. Coordinators manage the residents of their own facility (and nothing else) ---------------
drop policy if exists "patients_coord_select" on public.patients;
create policy "patients_coord_select" on public.patients
  for select using (
    managed_by_hospital_id is not null and exists (
      select 1 from public.hospital_coordinators hc
      where hc.id = auth.uid() and hc.hospital_id = patients.managed_by_hospital_id
    )
  );
drop policy if exists "patients_coord_insert" on public.patients;
create policy "patients_coord_insert" on public.patients
  for insert with check (
    managed_by_hospital_id is not null and exists (
      select 1 from public.hospital_coordinators hc
      where hc.id = auth.uid() and hc.hospital_id = patients.managed_by_hospital_id
    )
  );
drop policy if exists "patients_coord_update" on public.patients;
create policy "patients_coord_update" on public.patients
  for update using (
    managed_by_hospital_id is not null and exists (
      select 1 from public.hospital_coordinators hc
      where hc.id = auth.uid() and hc.hospital_id = patients.managed_by_hospital_id
    )
  ) with check (
    managed_by_hospital_id is not null and exists (
      select 1 from public.hospital_coordinators hc
      where hc.id = auth.uid() and hc.hospital_id = patients.managed_by_hospital_id
    )
  );

-- Nobody but a coordinator of that facility (or the server) can attach a patient record to a facility.
-- Stops an app user or caregiver from handing their own record to a facility.
create or replace function public.guard_patient_managed_by() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;   -- server (service role)
  if tg_op = 'INSERT' then
    if new.managed_by_hospital_id is not null and not exists (
      select 1 from public.hospital_coordinators hc where hc.id = auth.uid() and hc.hospital_id = new.managed_by_hospital_id
    ) then new.managed_by_hospital_id := null; end if;
  elsif new.managed_by_hospital_id is distinct from old.managed_by_hospital_id then
    new.managed_by_hospital_id := old.managed_by_hospital_id;
  end if;
  return new;
end $$;
drop trigger if exists guard_patient_managed_by on public.patients;
create trigger guard_patient_managed_by before insert or update on public.patients
  for each row execute function public.guard_patient_managed_by();

-- 3. Authorized family and caregiver contacts (no app account needed) ------------------------
-- A contact is only ever messaged when consent_at is set and revoked_at is empty.
-- Row level security is ON with no policies: only the CareVoy server reads or writes it,
-- so consent timestamps can't be set from a browser.
create table if not exists public.patient_contacts (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  patient_id uuid not null references public.patients(id) on delete cascade,
  hospital_id uuid not null references public.hospitals(id) on delete cascade,
  full_name text not null,
  relationship text,
  email text,
  phone text,
  notify_channel text not null default 'email' check (notify_channel in ('email', 'sms', 'both')),
  notify_confirmation boolean not null default true,
  notify_pickup boolean not null default true,
  notify_completion boolean not null default true,
  consent_at timestamptz,
  consent_method text check (consent_method is null or consent_method in ('verbal', 'written', 'electronic')),
  consent_recorded_by uuid,
  revoked_at timestamptz,
  revoked_by text check (revoked_by is null or revoked_by in ('contact', 'facility')),
  optout_token uuid not null default gen_random_uuid() unique
);
create index if not exists patient_contacts_patient_idx on public.patient_contacts (patient_id);
alter table public.patient_contacts enable row level security;

-- 4. Rides carry the resident link and a snapshot of what the driver needs --------------------
alter table public.rides
  add column if not exists resident_id uuid,  -- no FK on purpose: a second rides->patients FK makes patients(...) embeds ambiguous
  add column if not exists pickup_instructions text,
  add column if not exists escort_required boolean not null default false,
  add column if not exists preferred_nemt_partner_id uuid;  -- no FK on purpose (rides already links nemt_partners via nemt_partner_id)
create index if not exists rides_resident_idx on public.rides (resident_id) where resident_id is not null;

-- 5. Family notifications extend the existing notifications table -----------------------------
alter table public.notifications drop constraint if exists notifications_recipient_type_check;
alter table public.notifications add constraint notifications_recipient_type_check
  check (recipient_type in ('patient', 'coordinator', 'nemt', 'admin', 'family'));
alter table public.notifications
  add column if not exists ride_id uuid references public.rides(id) on delete set null,
  add column if not exists event text;
-- One message per contact, per ride event, per channel.
create unique index if not exists notifications_family_once
  on public.notifications (ride_id, event, recipient_id, channel) where recipient_type = 'family';

-- Facility-level switch. Off by default; nothing goes to family until a facility turns it on.
alter table public.facility_alerts add column if not exists family_notifications_enabled boolean not null default false;

-- 6. Ride status changes queue a family notification (sent by the server) ---------------------
create table if not exists public.family_notification_queue (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  ride_id uuid not null references public.rides(id) on delete cascade,
  event text not null check (event in ('ride_confirmed', 'provider_assigned', 'driver_en_route', 'driver_arrived', 'ride_completed', 'ride_cancelled')),
  processed_at timestamptz,
  result text,
  unique (ride_id, event)
);
create index if not exists family_queue_pending_idx on public.family_notification_queue (created_at) where processed_at is null;
alter table public.family_notification_queue enable row level security;

create or replace function public.queue_family_notification() returns trigger
language plpgsql security definer set search_path = public as $$
declare ev text;
begin
  if new.resident_id is null then return new; end if;
  if tg_op = 'INSERT' then
    if new.status = 'confirmed' then
      insert into public.family_notification_queue (ride_id, event) values (new.id, 'ride_confirmed') on conflict do nothing;
    end if;
    return new;
  end if;
  if new.status is distinct from old.status then
    ev := case new.status
      when 'confirmed'   then 'ride_confirmed'
      when 'assigned'    then 'provider_assigned'
      when 'en_route'    then 'driver_en_route'
      when 'in_progress' then 'driver_en_route'
      when 'arrived'     then 'driver_arrived'
      when 'completed'   then 'ride_completed'
      when 'cancelled'   then case when old.status in ('confirmed', 'assigned', 'en_route', 'in_progress', 'arrived') then 'ride_cancelled' end
    end;
    if ev is not null then
      insert into public.family_notification_queue (ride_id, event) values (new.id, ev) on conflict do nothing;
    end if;
  end if;
  if new.nemt_partner_id is not null and new.nemt_partner_id is distinct from old.nemt_partner_id and new.status not in ('cancelled', 'completed') then
    insert into public.family_notification_queue (ride_id, event) values (new.id, 'provider_assigned') on conflict do nothing;
  end if;
  return new;
end $$;
drop trigger if exists queue_family_notification on public.rides;
create trigger queue_family_notification after insert or update of status, nemt_partner_id on public.rides
  for each row execute function public.queue_family_notification();
