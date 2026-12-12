-- STAGING ONLY. Fake demo data for the staging database. Never run this on the live project.
-- Run in the staging Supabase SQL editor AFTER you have created four test users in
-- Authentication > Users (tick "Auto Confirm User") and put their emails below.
-- Safe to run more than once. All patient emails and phone numbers are fake (example.com, 555 numbers), so no real person is ever messaged.

do $$
declare
  e_admin       text := 'admin@example.com';        -- EDIT: your staging admin login
  e_coordinator text := 'coordinator@example.com';  -- EDIT: your staging facility coordinator login
  e_driver      text := 'driver@example.com';       -- EDIT: your staging transportation partner login
  hid uuid; pid uuid; res uuid; uid_admin uuid; uid_coord uuid; uid_driver uuid;
  d date := current_date;
begin
  select id into uid_admin  from auth.users where lower(email) = lower(e_admin);
  select id into uid_coord  from auth.users where lower(email) = lower(e_coordinator);
  select id into uid_driver from auth.users where lower(email) = lower(e_driver);
  if uid_admin is null or uid_coord is null or uid_driver is null then
    raise exception 'Create the three users in Authentication > Users first, then fix the emails at the top of this script.';
  end if;

  -- Facility, active with a paid-up plan so every screen unlocks
  select id into hid from public.hospitals where name = 'Demo Care Center (Staging)';
  if hid is null then
    insert into public.hospitals (name, address, city, state, contact_email, tier, active)
    values ('Demo Care Center (Staging)', '100 Test Way', 'Columbus', 'OH', e_coordinator, 'starter', true) returning id into hid;
  end if;
  insert into public.facility_billing (hospital_id, subscription_status, ride_limit, monthly_price_cents)
  values (hid, 'active', 75, 0) on conflict (hospital_id) do update set subscription_status = 'active';
  insert into public.hospital_coordinators (id, hospital_id, full_name, email)
  values (uid_coord, hid, 'Casey Coordinator', e_coordinator) on conflict (id) do update set hospital_id = hid;

  -- Transportation partner and the two staff logins
  select id into pid from public.nemt_partners where company_name = 'Demo Rides (Staging)';
  if pid is null then
    insert into public.nemt_partners (company_name, contact_name, contact_email, contact_phone, city, state, active)
    values ('Demo Rides (Staging)', 'Dana Driver', e_driver, '+15555550101', 'Columbus', 'OH', true) returning id into pid;
  end if;
  insert into public.staff (id, email, full_name, role) values (uid_admin, e_admin, 'Alex Admin', 'admin')
    on conflict (id) do update set role = 'admin';
  insert into public.staff (id, email, full_name, role, nemt_partner_id) values (uid_driver, e_driver, 'Dana Driver', 'nemt', pid)
    on conflict (id) do update set role = 'nemt', nemt_partner_id = pid;

  -- A resident with a transportation profile and one authorized family contact (consent recorded)
  select id into res from public.patients where email = 'margaret.test@example.com' and managed_by_hospital_id = hid;
  if res is null then
    insert into public.patients (full_name, email, phone, managed_by_hospital_id, default_mobility_needs, vehicle_requirements,
                                 preferred_nemt_partner_id, pickup_instructions, transport_preferences, companion_requirement)
    values ('Margaret Test', 'margaret.test@example.com', '+15555550111', hid, 'wheelchair', 'wheelchair_van', pid,
            'Meet at the side door and ask for the nurse station on 2.', 'Mornings only', 'companion_allowed') returning id into res;
  end if;
  if not exists (select 1 from public.patient_contacts where patient_id = res) then
    insert into public.patient_contacts (patient_id, hospital_id, full_name, relationship, email, notify_channel,
                                         notify_confirmation, notify_pickup, notify_completion, consent_at, consent_method, consent_recorded_by)
    values (res, hid, 'Dee Test', 'Daughter', 'family.test@example.com', 'email', true, true, true, now(), 'verbal', uid_coord);
  end if;

  -- Rides across the lifecycle (skipped if the demo rides already exist)
  if not exists (select 1 from public.rides where hospital_id = hid and contact_email like '%.test@example.com') then
    insert into public.rides (hospital_id, patient_name, contact_email, contact_phone, procedure_type, ride_type, pickup_time, status,
                              nemt_partner_id, driver_name, driver_phone, mobility_needs, dropoff_address, hospital_name, hospital_state, resident_id, pickup_instructions)
    values
      (hid, 'Margaret Test', 'margaret.test@example.com', '+15555550111', 'dialysis', 'pre_op',  (d + time '09:30') at time zone 'America/New_York', 'confirmed', null, null, null, 'wheelchair', 'Demo Care Center (Staging), Columbus', 'Demo Care Center (Staging)', 'OH', res, 'Meet at the side door and ask for the nurse station on 2.'),
      (hid, 'Sam Sample',    'sam.test@example.com',      '+15555550112', 'therapy',  'pre_op',  (d + time '11:00') at time zone 'America/New_York', 'assigned',  pid,  'Dana Driver', '+15555550101', null, 'Demo Care Center (Staging), Columbus', 'Demo Care Center (Staging)', 'OH', null, null),
      (hid, 'Pat Placeholder','pat.test@example.com',     '+15555550113', 'dialysis', 'pre_op',  (d + time '13:15') at time zone 'America/New_York', 'no_response', null, null, null, null, 'Demo Care Center (Staging), Columbus', 'Demo Care Center (Staging)', 'OH', null, null),
      (hid, 'Lee Example',   'lee.test@example.com',      '+15555550114', 'follow_up','post_op', (d - 1 + time '15:00') at time zone 'America/New_York', 'completed', pid, 'Dana Driver', '+15555550101', null, null, 'Demo Care Center (Staging)', 'OH', null, null),
      (hid, 'Margaret Test', 'margaret.test@example.com', '+15555550111', 'dialysis', 'pre_op',  (d + 3 + time '09:30') at time zone 'America/New_York', 'invited', null, null, null, 'wheelchair', 'Demo Care Center (Staging), Columbus', 'Demo Care Center (Staging)', 'OH', res, null);
  end if;
end $$;
