-- =============================================================================
-- Drop the pre-rewrite schema.
--
-- DESTRUCTIVE. This removes the original users, tickets and reimbursements
-- tables and everything in them. It runs before the new schema because several
-- table names are reused with different columns, and `create table if not
-- exists` would otherwise match the old table and quietly skip creating the
-- new one.
--
-- This was a deliberate choice to start clean rather than migrate: the old
-- receipts had already been reimbursed and were due to be cleared anyway. A
-- JSON + image snapshot was taken beforehand and kept outside the repo.
--
-- Everything is guarded with IF EXISTS, so this is a no-op on a fresh project
-- and safe to re-run.
-- =============================================================================

-- Views first — they depend on the tables below.
drop view if exists public.user_ticket_summary;
drop view if exists public.reimbursement_summary;

-- Child tables before parents so the foreign keys don't complain. CASCADE
-- covers anything else still pointing at them.
drop table if exists public.reimbursement_tickets cascade;
drop table if exists public.reimbursements       cascade;
drop table if exists public.tickets              cascade;
drop table if exists public.users                cascade;

-- Renamed copies, in case an earlier attempt at the legacy-upgrade path ran.
drop table if exists public.reimbursement_tickets_legacy cascade;
drop table if exists public.reimbursements_legacy        cascade;
drop table if exists public.tickets_legacy               cascade;
drop table if exists public.users_legacy                 cascade;

-- The old trigger helper. The new schema defines its own.
drop function if exists public.update_updated_at_column() cascade;
