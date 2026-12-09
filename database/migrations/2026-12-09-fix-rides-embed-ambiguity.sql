-- Fix: the 2026-12-08 migration gave rides a second foreign key to patients (resident_id) and to nemt_partners
-- (preferred_nemt_partner_id). PostgREST then cannot tell which one `patients(...)` / `nemt_partners(...)` means
-- in an embedded select on rides and returns an error, which breaks every screen and API that embeds them
-- (receipts, driver/admin/coordinator apps). Dropping the two constraints restores the old behavior.
-- The columns and data stay; ownership is already checked by the trigger and the family notification processor.
-- Safe to run more than once.
alter table public.rides drop constraint if exists rides_resident_id_fkey;
alter table public.rides drop constraint if exists rides_preferred_nemt_partner_id_fkey;
