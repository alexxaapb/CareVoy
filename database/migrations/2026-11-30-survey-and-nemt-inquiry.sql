-- Patient interest survey (QR codes on facility posters and patient cards) and NEMT partner inquiry
-- (QR code on the NEMT business postcard). Both forms are public; rows are written only by the API
-- server with the service role, so RLS is on and there are no policies.
-- The survey asks no health conditions. Contact details are optional and need a consent tick.

create table if not exists public.survey_responses (
  id uuid primary key default gen_random_uuid(),
  loc text,                                   -- which QR code / location the person scanned (from ?loc=)
  respondent text check (respondent in ('patient','caregiver','other')),
  interested text not null check (interested in ('yes','maybe','no')),
  helps text[] not null default '{}',         -- what would make transportation easier
  frequency text check (frequency in ('multiple_weekly','weekly','monthly','occasionally')),
  facility_interest text check (facility_interest in ('yes','maybe','no')),
  notify_facility boolean not null default false,
  facility_name text,
  zip text,
  contact_name text,
  contact_email text,
  contact_phone text,
  contact_consent boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists survey_responses_loc_idx on public.survey_responses (loc, created_at desc);
create index if not exists survey_responses_created_idx on public.survey_responses (created_at desc);
alter table public.survey_responses enable row level security;

create table if not exists public.nemt_inquiries (
  id uuid primary key default gen_random_uuid(),
  loc text,
  company_name text not null,
  contact_name text not null,
  service_locations text not null,
  transport_types text[] not null default '{}',
  capacity text,
  facilities_served text,
  intro_interest text check (intro_interest in ('yes','maybe','no')),
  contact_email text not null,
  contact_phone text,
  created_at timestamptz not null default now()
);
create index if not exists nemt_inquiries_created_idx on public.nemt_inquiries (created_at desc);
alter table public.nemt_inquiries enable row level security;
