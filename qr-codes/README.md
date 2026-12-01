# QR codes for the CareVoy patient survey

One shared survey, one link: `https://partners.carevoy.co/survey?loc=<code>`

Everyone answers the same questions: patients, family members and caregivers, and people referred by NEMT partners. The `loc` code is saved with every response, so each poster or card batch gets its own QR code and you can compare demand by location.

## Make codes
1. Add a row per poster/card batch to `locations.csv` (`code,label`). Codes are lowercase letters, numbers and dashes, for example `dialysis-dallas-01`. The label is a reminder of where that code goes.
2. `cd qr-codes && npm install && npm run make`
3. PNG (print) and SVG (design tools) files, plus `manifest.csv`, are written to `qr-codes/out/`.

## Before the first print run
Run `database/migrations/2026-11-30-survey.sql` in the Supabase SQL editor. Until then the form shows an error and saves nothing.

## See the results (Supabase SQL editor)
```sql
-- Responses and interest by location
select coalesce(loc,'(no code)') as location,
       count(*) as responses,
       count(*) filter (where interested = 'yes') as interested_yes,
       count(*) filter (where facility_interest = 'yes') as want_facility_to_offer_carevoy,
       count(*) filter (where notify_facility) as ok_to_share_interest_with_facility,
       count(*) filter (where missed_appointment in ('yes','sometimes')) as missed_or_late_for_appointment,
       count(*) filter (where contact_consent) as asked_for_follow_up
from survey_responses group by 1 order by responses desc;

-- Demand by the facility people named (question 8)
select lower(trim(facility_name)) as facility, count(*) as responses,
       count(*) filter (where facility_interest = 'yes') as want_carevoy
from survey_responses where facility_name is not null group by 1 order by responses desc;

-- Who arranges rides, and how often transportation caused a missed or late appointment
select arranger, count(*) as responses,
       round(100.0 * count(*) filter (where missed_appointment in ('yes','sometimes')) / nullif(count(*) filter (where missed_appointment is not null),0)) as pct_missed_or_late
from survey_responses group by 1 order by responses desc;

-- People who asked to be contacted
select created_at, loc, facility_name, contact_name, contact_phone, contact_email
from survey_responses where contact_consent order by created_at desc;
```
Patient contact details are never put in email. A heads-up email goes to partners@carevoy.co when someone asks for a follow-up; the details stay in the database.
