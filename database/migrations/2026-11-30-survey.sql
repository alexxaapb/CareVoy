-- One shared interest survey (QR codes on facility posters, postcards, and cards handed out by NEMT
-- partners). The form is public; rows are written only by the API server with the service role, so
-- RLS is on and there are no policies.
-- The survey asks no health conditions. Contact details are optional and need a consent tick.

create table if not exists public.survey_responses (
  id uuid primary key default gen_random_uuid(),
  loc text,                                   -- which QR code / location the person scanned (from ?loc=)
  interested text not null check (interested in ('yes','maybe','no')),
  helps text[] not null default '{}',         -- what would make transportation easier
  frequency text check (frequency in ('multiple_weekly','weekly','monthly','occasionally')),
  facility_interest text check (facility_interest in ('yes','maybe','no')),
  notify_facility boolean not null default false,
  facility_name text,
  contact_name text,
  contact_email text,
  contact_phone text,
  contact_consent boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists survey_responses_loc_idx on public.survey_responses (loc, created_at desc);
create index if not exists survey_responses_created_idx on public.survey_responses (created_at desc);
alter table public.survey_responses enable row level security;
