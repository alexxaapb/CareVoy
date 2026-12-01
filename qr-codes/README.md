# QR codes for the patient survey and NEMT inquiry

Two public pages on the partners domain:

| Page | Link | Use it for |
|---|---|---|
| Patient interest survey | `https://partners.carevoy.co/survey?loc=<code>` | Facility posters, facility postcards, caregiver cards, cards NEMT drivers hand to patients |
| NEMT partner inquiry | `https://partners.carevoy.co/nemt-inquiry?loc=<code>` | NEMT business postcard |

The `loc` code is saved with every response, so each poster or card batch gets its own code and the questions stay identical.

## Make codes
1. Add a row per poster/card batch to `locations.csv` (`code,form,label`). Codes are lowercase letters, numbers and dashes, for example `dialysis-dallas-01`.
2. `cd qr-codes && npm install && npm run make`
3. PNG (print) and SVG (design tools) files, plus `manifest.csv`, are written to `qr-codes/out/`.

## Before the first print run
Run `database/migrations/2026-11-30-survey-and-nemt-inquiry.sql` in the Supabase SQL editor. Until then the forms show an error and save nothing.

## See the results (Supabase SQL editor)
```sql
-- Responses and interest by location
select coalesce(loc,'(no code)') as location,
       count(*) as responses,
       count(*) filter (where interested = 'yes') as interested_yes,
       count(*) filter (where facility_interest = 'yes') as want_facility_to_work_with_carevoy,
       count(*) filter (where notify_facility) as ok_to_notify_facility,
       count(*) filter (where contact_consent) as asked_for_follow_up
from survey_responses group by 1 order by responses desc;

-- People who asked to be contacted
select created_at, loc, facility_name, zip, contact_name, contact_phone, contact_email
from survey_responses where contact_consent order by created_at desc;

-- NEMT inquiries
select created_at, company_name, contact_name, contact_email, contact_phone, service_locations, intro_interest
from nemt_inquiries order by created_at desc;
```
Patient contact details are never put in email. A heads-up email goes to partners@carevoy.co when someone asks for a follow-up; the details stay in the database.
