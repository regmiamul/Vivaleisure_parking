-- =============================================================================
-- Step 3 of the upgrade — copy receipts and claims onto the new schema.
--
-- Run order:
--   0000_rename_legacy.sql      renames users -> users_legacy, etc.
--   0001_initial_schema.sql     creates the new tables
--   scripts/migrate-users.mjs   creates auth.users + profiles rows
--   this file                   copies the data across
--
-- The script must come first: tickets reference profiles, and profiles are
-- keyed by auth.users.id, which only exists once the accounts have been made.
--
-- Nothing here touches password_hash. Those bcrypt hashes cannot be imported
-- into Supabase Auth and are replaced by the credentials issued in step 3.
--
-- Safe to re-run: every insert is `on conflict do nothing`.
-- =============================================================================

do $$
declare
  v_missing text;
  v_tickets integer;
  v_reimbursements integer;
begin
  if to_regclass('public.users_legacy') is null then
    raise notice 'No public.users_legacy table — nothing to migrate.';
    return;
  end if;

  -- ---------------------------------------------------------------------------
  -- Every legacy user must already have a profile. Fail loudly rather than
  -- silently dropping somebody's receipts on the floor.
  -- ---------------------------------------------------------------------------
  select string_agg(u.email, ', ')
    into v_missing
  from public.users_legacy u
  where not exists (
    select 1 from public.profiles p where lower(p.email) = lower(u.email)
  );

  if v_missing is not null then
    raise exception
      'These legacy users have no profile yet — run scripts/migrate-users.mjs first: %',
      v_missing;
  end if;

  -- ---------------------------------------------------------------------------
  -- Receipts
  --   cost DECIMAL dollars -> cost_cents integer
  --   image_url (public)   -> image_path (bucket-relative)
  --   image_base64 dropped: it only ever held a 1000-character truncation of a
  --                         data URL, which is not a decodable image.
  -- ---------------------------------------------------------------------------
  insert into public.tickets (
    id, user_id, date, cost_cents, image_path, ocr_text, confidence,
    needs_review, is_finalized, created_at, updated_at
  )
  select
    l.id,
    p.id,
    l.date,
    -- round() before the cast: 24.99::numeric * 100 can land on 2498.9999.
    greatest(1, round(l.cost * 100)::integer),
    nullif(regexp_replace(coalesce(l.image_url, ''), '^.*/ticket-images/', ''), ''),
    left(coalesce(l.ocr_text, ''), 2000),
    l.confidence,
    coalesce(l.needs_review, false),
    coalesce(l.is_finalized, false),
    coalesce(l.created_at, now()),
    coalesce(l.updated_at, now())
  from public.tickets_legacy l
  join public.users_legacy u on u.id = l.user_id
  join public.profiles p on lower(p.email) = lower(u.email)
  where l.cost is not null
    and l.cost > 0
    and l.date is not null
  on conflict (id) do nothing;

  get diagnostics v_tickets = row_count;

  -- ---------------------------------------------------------------------------
  -- Reimbursements
  -- ---------------------------------------------------------------------------
  insert into public.reimbursements (
    id, user_id, period_start, period_end, total_cents, ticket_count,
    pdf_path, excel_path, status, finalized_at, finalized_by, notes,
    created_at, updated_at
  )
  select
    l.id,
    p.id,
    l.period_start,
    l.period_end,
    round(l.total_amount * 100)::integer,
    l.ticket_count,
    -- The legacy bucket name was missing its leading "r".
    nullif(regexp_replace(coalesce(l.pdf_url, ''),   '^.*/e?imbursement-pdfs/', ''), ''),
    nullif(regexp_replace(coalesce(l.excel_url, ''), '^.*/reimbursement-excel/', ''), ''),
    case when l.status in ('pending', 'finalized', 'paid') then l.status
         else 'finalized' end,
    l.finalized_at,
    fp.id,
    l.notes,
    coalesce(l.created_at, now()),
    coalesce(l.updated_at, now())
  from public.reimbursements_legacy l
  join public.users_legacy u on u.id = l.user_id
  join public.profiles p on lower(p.email) = lower(u.email)
  left join public.users_legacy fu on fu.id = l.finalized_by
  left join public.profiles fp on lower(fp.email) = lower(fu.email)
  where l.period_end >= l.period_start
    and l.total_amount is not null
  on conflict (id) do nothing;

  get diagnostics v_reimbursements = row_count;

  -- ---------------------------------------------------------------------------
  -- Links between the two
  -- ---------------------------------------------------------------------------
  if to_regclass('public.reimbursement_tickets_legacy') is not null then
    insert into public.reimbursement_tickets (reimbursement_id, ticket_id)
    select l.reimbursement_id, l.ticket_id
    from public.reimbursement_tickets_legacy l
    join public.reimbursements r on r.id = l.reimbursement_id
    join public.tickets t on t.id = l.ticket_id
    on conflict do nothing;
  end if;

  raise notice 'Migrated % receipt(s) and % reimbursement(s).', v_tickets, v_reimbursements;
end;
$$;

-- -----------------------------------------------------------------------------
-- Verification. Compare these against the legacy tables before dropping
-- anything. A mismatch usually means a row failed a check constraint — a
-- non-positive cost, a null date, or a period that ends before it starts.
-- -----------------------------------------------------------------------------
select
  (select count(*) from public.tickets_legacy)        as legacy_tickets,
  (select count(*) from public.tickets)               as migrated_tickets,
  (select count(*) from public.reimbursements_legacy) as legacy_reimbursements,
  (select count(*) from public.reimbursements)        as migrated_reimbursements,
  (select count(*) from public.users_legacy)          as legacy_users,
  (select count(*) from public.profiles)              as profiles;

-- Once the numbers line up and the app looks right:
--
--   drop table if exists public.reimbursement_tickets_legacy;
--   drop table if exists public.reimbursements_legacy;
--   drop table if exists public.tickets_legacy;
--   drop table if exists public.users_legacy;
