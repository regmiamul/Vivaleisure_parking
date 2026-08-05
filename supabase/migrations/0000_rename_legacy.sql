-- =============================================================================
-- Step 0 of the upgrade — get the legacy tables out of the way.
--
-- ONLY needed when upgrading an existing deployment. On a fresh project this
-- file finds nothing and does nothing, so it is safe to run either way.
--
-- This must run BEFORE 0001. The new schema declares `create table if not
-- exists public.tickets`, which would otherwise match the legacy table, skip
-- creating the new one, and leave the app pointed at the old columns.
--
-- Full order:
--   0000_rename_legacy.sql        <- this file
--   0001_initial_schema.sql
--   scripts/migrate-users.mjs
--   0002_migrate_legacy_data.sql
--
-- Nothing is dropped. The renamed tables are the rollback path until you choose
-- to remove them.
-- =============================================================================

do $$
declare
  v_pairs text[][] := array[
    ['reimbursement_tickets', 'reimbursement_tickets_legacy'],
    ['reimbursements',        'reimbursements_legacy'],
    ['tickets',               'tickets_legacy'],
    ['users',                 'users_legacy']
  ];
  v_pair text[];
begin
  -- These views depend on the old tables and would block the renames.
  drop view if exists public.user_ticket_summary;
  drop view if exists public.reimbursement_summary;

  foreach v_pair slice 1 in array v_pairs
  loop
    if to_regclass('public.' || v_pair[1]) is not null
       and to_regclass('public.' || v_pair[2]) is null
    then
      execute format('alter table public.%I rename to %I', v_pair[1], v_pair[2]);
      raise notice 'Renamed public.% to public.%', v_pair[1], v_pair[2];
    end if;
  end loop;
end;
$$;

-- The legacy users table still holds bcrypt password hashes, and until now the
-- anon key could read all of them. Shut that off immediately — these tables are
-- being kept only so the migration can be verified and rolled back.
do $$
declare
  v_table text;
begin
  foreach v_table in array array[
    'users_legacy', 'tickets_legacy', 'reimbursements_legacy',
    'reimbursement_tickets_legacy'
  ]
  loop
    if to_regclass('public.' || v_table) is not null then
      execute format('alter table public.%I enable row level security', v_table);
      execute format('alter table public.%I force row level security', v_table);
      execute format('revoke all on public.%I from anon, authenticated', v_table);
    end if;
  end loop;
end;
$$;
