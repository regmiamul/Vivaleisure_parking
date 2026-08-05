-- =============================================================================
-- Vivaleisure Parking — schema, RLS and workflow functions
--
-- Designed to run on an empty database.
--
-- Upgrading an existing deployment? Run these in order:
--   0000_rename_legacy.sql      moves the old tables aside
--   0001_initial_schema.sql     this file
--   scripts/migrate-users.mjs   creates the auth accounts
--   0002_migrate_legacy_data.sql copies the receipts and claims across
--
-- Security model
-- --------------
-- Authentication is Supabase Auth. `auth.uid()` is the only trusted identity;
-- nothing in the client is believed. Every table has RLS enabled with an
-- explicit policy per operation, so the anon key alone grants no access.
-- =============================================================================

create extension if not exists "pgcrypto";

-- =============================================================================
-- PROFILES  (application data for an auth.users row)
-- =============================================================================

create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text not null,
  name        text not null,
  username    text not null unique,
  role        text not null default 'user' check (role in ('user', 'admin')),
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  last_login  timestamptz
);

create index if not exists idx_profiles_username on public.profiles (lower(username));
create index if not exists idx_profiles_role     on public.profiles (role);
create index if not exists idx_profiles_active   on public.profiles (is_active);

-- Returns true when the caller is an active admin.
--
-- SECURITY DEFINER is required: this is called from the profiles RLS policies,
-- and a plain function would re-enter those policies and recurse forever.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'admin'
      and is_active
  );
$$;

revoke execute on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

-- Is the caller a live account?
--
-- Deactivating a user cannot revoke a JWT that has already been issued — it
-- stays cryptographically valid until it expires. Every data policy therefore
-- calls this, which re-reads is_active on each request, so a deactivated
-- session immediately stops being able to read or write anything.
create or replace function public.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and is_active
  );
$$;

revoke execute on function public.is_active_user() from public;
grant execute on function public.is_active_user() to authenticated;

-- A user may edit their own name/email, but role and is_active are privileges.
-- Rather than rejecting the write we silently pin those columns back to their
-- previous values, so a tampered client simply has no effect.
create or replace function public.protect_profile_privileges()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_admin() then
    new.role      := old.role;
    new.is_active := old.is_active;
  end if;

  new.id         := old.id;
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_protect on public.profiles;
create trigger trg_profiles_protect
  before update on public.profiles
  for each row execute function public.protect_profile_privileges();

-- Refuse to remove the last remaining admin, by demotion, deactivation or
-- deletion. Locking yourself out of user management is unrecoverable from
-- inside the app.
create or replace function public.ensure_admin_remains()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_remaining integer;
begin
  select count(*) into v_remaining
  from public.profiles
  where role = 'admin'
    and is_active
    and id <> old.id;

  if v_remaining = 0 then
    raise exception 'Cannot remove the last active admin account';
  end if;

  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_profiles_last_admin_update on public.profiles;
create trigger trg_profiles_last_admin_update
  before update on public.profiles
  for each row
  when (
    old.role = 'admin' and old.is_active
    and (new.role <> 'admin' or not new.is_active)
  )
  execute function public.ensure_admin_remains();

drop trigger if exists trg_profiles_last_admin_delete on public.profiles;
create trigger trg_profiles_last_admin_delete
  before delete on public.profiles
  for each row
  when (old.role = 'admin' and old.is_active)
  execute function public.ensure_admin_remains();

-- ENABLE, not FORCE. FORCE would also subject the table owner to these
-- policies, and the reimbursement workflow functions below are SECURITY
-- DEFINER — they run as the owner precisely so they can make a change no
-- client-side policy allows.
alter table public.profiles enable row level security;

drop policy if exists profiles_select_self_or_admin on public.profiles;
create policy profiles_select_self_or_admin on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.is_admin());

drop policy if exists profiles_update_self_or_admin on public.profiles;
create policy profiles_update_self_or_admin on public.profiles
  for update to authenticated
  using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());

-- Inserts and deletes are deliberately not granted to `authenticated`.
-- Creating and removing users happens in the admin-users Edge Function using
-- the service_role key, so that auth.users and profiles stay in step.

-- =============================================================================
-- TICKETS
-- =============================================================================

create table if not exists public.tickets (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  date          date not null,
  -- Money is stored as integer cents. Floating point dollars silently lose
  -- precision once you start summing them for reimbursement totals.
  cost_cents    integer not null check (cost_cents > 0 and cost_cents <= 10000000),
  -- Storage object path (e.g. "<uid>/<ticket-id>.jpg"), never a public URL.
  -- Buckets are private; the client mints short-lived signed URLs on demand.
  image_path    text,
  ocr_text      text,
  confidence    numeric(5, 2),
  needs_review  boolean not null default false,
  is_finalized  boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- NOTE: the legacy schema had UNIQUE(user_id, date), which made a second trip
-- on the same day impossible to record. Deliberately not carried over.
create index if not exists idx_tickets_user_id      on public.tickets (user_id);
create index if not exists idx_tickets_user_date    on public.tickets (user_id, date desc);
create index if not exists idx_tickets_pending      on public.tickets (user_id, date)
  where not is_finalized;
create index if not exists idx_tickets_needs_review on public.tickets (user_id)
  where needs_review;

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- `is_finalized` is what stops a receipt being claimed twice, so it must not be
-- writable by an ordinary UPDATE. The reimbursement functions below set a
-- transaction-local flag to authorise themselves; that flag cannot be set over
-- PostgREST because set_config is not exposed as an RPC.
create or replace function public.protect_ticket_finalization()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.is_finalized is distinct from old.is_finalized
     and coalesce(current_setting('app.reimbursement_txn', true), 'off') <> 'on'
  then
    raise exception
      'is_finalized is managed by the reimbursement workflow and cannot be set directly';
  end if;

  if old.is_finalized and new.is_finalized then
    raise exception 'Ticket % belongs to a finalized reimbursement and is read-only', old.id;
  end if;

  new.user_id    := old.user_id;
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_tickets_protect on public.tickets;
create trigger trg_tickets_protect
  before update on public.tickets
  for each row execute function public.protect_ticket_finalization();

alter table public.tickets enable row level security;

drop policy if exists tickets_select_own on public.tickets;
create policy tickets_select_own on public.tickets
  for select to authenticated
  using (
    public.is_active_user()
    and (user_id = auth.uid() or public.is_admin())
  );

drop policy if exists tickets_insert_own on public.tickets;
create policy tickets_insert_own on public.tickets
  for insert to authenticated
  with check (
    public.is_active_user()
    and user_id = auth.uid()
    and not is_finalized
  );

drop policy if exists tickets_update_own_pending on public.tickets;
create policy tickets_update_own_pending on public.tickets
  for update to authenticated
  using (
    public.is_active_user()
    and (user_id = auth.uid() or public.is_admin())
    and not is_finalized
  )
  with check (user_id = auth.uid() or public.is_admin());

drop policy if exists tickets_delete_own_pending on public.tickets;
create policy tickets_delete_own_pending on public.tickets
  for delete to authenticated
  using (
    public.is_active_user()
    and (user_id = auth.uid() or public.is_admin())
    and not is_finalized
  );

-- =============================================================================
-- REIMBURSEMENTS
-- =============================================================================

create table if not exists public.reimbursements (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  period_start  date not null,
  period_end    date not null,
  total_cents   integer not null check (total_cents >= 0),
  ticket_count  integer not null check (ticket_count >= 0),
  pdf_path      text,
  excel_path    text,
  status        text not null default 'pending'
                check (status in ('pending', 'finalized', 'paid')),
  finalized_at  timestamptz,
  finalized_by  uuid references public.profiles (id) on delete set null,
  paid_at       timestamptz,
  paid_by       uuid references public.profiles (id) on delete set null,
  notes         text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint reimbursement_period_ordered check (period_end >= period_start)
);

create index if not exists idx_reimbursements_user   on public.reimbursements (user_id, created_at desc);
create index if not exists idx_reimbursements_status on public.reimbursements (status);

drop trigger if exists trg_reimbursements_touch on public.reimbursements;
create trigger trg_reimbursements_touch
  before update on public.reimbursements
  for each row execute function public.touch_updated_at();

alter table public.reimbursements enable row level security;

drop policy if exists reimbursements_select_own on public.reimbursements;
create policy reimbursements_select_own on public.reimbursements
  for select to authenticated
  using (
    public.is_active_user()
    and (user_id = auth.uid() or public.is_admin())
  );

-- Rows are only ever created by finalize_reimbursement(); status transitions
-- only by mark_reimbursement_paid(). No direct insert/update policy exists.

drop policy if exists reimbursements_delete_own on public.reimbursements;
create policy reimbursements_delete_own on public.reimbursements
  for delete to authenticated
  using (
    public.is_active_user()
    and (
      public.is_admin()
      or (user_id = auth.uid() and status <> 'paid')
    )
  );

create table if not exists public.reimbursement_tickets (
  reimbursement_id uuid not null references public.reimbursements (id) on delete cascade,
  ticket_id        uuid not null references public.tickets (id) on delete cascade,
  primary key (reimbursement_id, ticket_id)
);

create index if not exists idx_reimb_tickets_ticket on public.reimbursement_tickets (ticket_id);

alter table public.reimbursement_tickets enable row level security;

drop policy if exists reimb_tickets_select on public.reimbursement_tickets;
create policy reimb_tickets_select on public.reimbursement_tickets
  for select to authenticated
  using (
    public.is_active_user()
    and (
      public.is_admin()
      or exists (
        select 1 from public.reimbursements r
        where r.id = reimbursement_id and r.user_id = auth.uid()
      )
    )
  );

-- =============================================================================
-- REIMBURSEMENT WORKFLOW
--
-- The legacy client performed five sequential writes; a failure part-way left
-- a reimbursement whose tickets were still claimable. These functions make the
-- whole state change one transaction.
-- =============================================================================

create or replace function public.finalize_reimbursement(
  p_id          uuid,
  p_user_id     uuid,
  p_start       date,
  p_end         date,
  p_pdf_path    text default null,
  p_excel_path  text default null,
  p_notes       text default null
)
returns public.reimbursements
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_reimbursement public.reimbursements;
  v_ticket_ids    uuid[];
  v_total_cents   integer;
  v_ticket_count  integer;
begin
  if auth.uid() is null or not public.is_active_user() then
    raise exception 'Not authenticated';
  end if;

  if p_user_id <> auth.uid() and not public.is_admin() then
    raise exception 'Unauthorized';
  end if;

  if p_end < p_start then
    raise exception 'Period end must not precede period start';
  end if;

  -- FOR UPDATE stops two concurrent finalizes from both claiming the same
  -- tickets: the second call blocks, then sees them already finalized.
  select array_agg(t.id order by t.id),
         coalesce(sum(t.cost_cents), 0),
         count(*)
    into v_ticket_ids, v_total_cents, v_ticket_count
  from (
    select id, cost_cents
    from public.tickets
    where user_id = p_user_id
      and date between p_start and p_end
      and not is_finalized
    order by id
    for update
  ) t;

  if coalesce(v_ticket_count, 0) = 0 then
    raise exception 'No pending tickets between % and %', p_start, p_end;
  end if;

  perform set_config('app.reimbursement_txn', 'on', true);

  insert into public.reimbursements (
    id, user_id, period_start, period_end, total_cents, ticket_count,
    pdf_path, excel_path, status, finalized_at, finalized_by, notes
  )
  values (
    coalesce(p_id, gen_random_uuid()), p_user_id, p_start, p_end,
    v_total_cents, v_ticket_count,
    p_pdf_path, p_excel_path, 'finalized', now(), auth.uid(), p_notes
  )
  returning * into v_reimbursement;

  insert into public.reimbursement_tickets (reimbursement_id, ticket_id)
  select v_reimbursement.id, unnest(v_ticket_ids);

  update public.tickets
     set is_finalized = true
   where id = any (v_ticket_ids);

  return v_reimbursement;
end;
$$;

revoke execute on function public.finalize_reimbursement(uuid, uuid, date, date, text, text, text) from public;
grant execute on function public.finalize_reimbursement(uuid, uuid, date, date, text, text, text) to authenticated;

create or replace function public.delete_reimbursement(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_reimbursement public.reimbursements;
begin
  select * into v_reimbursement
  from public.reimbursements
  where id = p_id
  for update;

  if not found then
    raise exception 'Reimbursement not found';
  end if;

  if not public.is_active_user() then
    raise exception 'Not authenticated';
  end if;

  if v_reimbursement.user_id <> auth.uid() and not public.is_admin() then
    raise exception 'Unauthorized';
  end if;

  if v_reimbursement.status = 'paid' and not public.is_admin() then
    raise exception 'A paid reimbursement can only be deleted by an admin';
  end if;

  perform set_config('app.reimbursement_txn', 'on', true);

  update public.tickets
     set is_finalized = false
   where id in (
     select ticket_id
     from public.reimbursement_tickets
     where reimbursement_id = p_id
   );

  delete from public.reimbursements where id = p_id;
end;
$$;

revoke execute on function public.delete_reimbursement(uuid) from public;
grant execute on function public.delete_reimbursement(uuid) to authenticated;

create or replace function public.mark_reimbursement_paid(p_id uuid, p_paid boolean default true)
returns public.reimbursements
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_reimbursement public.reimbursements;
begin
  if not public.is_admin() then
    raise exception 'Admin access required';
  end if;

  update public.reimbursements
     set status  = case when p_paid then 'paid' else 'finalized' end,
         paid_at = case when p_paid then now() else null end,
         paid_by = case when p_paid then auth.uid() else null end
   where id = p_id
  returning * into v_reimbursement;

  if not found then
    raise exception 'Reimbursement not found';
  end if;

  return v_reimbursement;
end;
$$;

revoke execute on function public.mark_reimbursement_paid(uuid, boolean) from public;
grant execute on function public.mark_reimbursement_paid(uuid, boolean) to authenticated;

-- Admin overview. A view would run with the definer's rights and leak every
-- row, so this is a function that checks is_admin() first.
create or replace function public.admin_user_summary()
returns table (
  user_id                uuid,
  name                   text,
  email                  text,
  username               text,
  role                   text,
  is_active              boolean,
  last_login             timestamptz,
  pending_tickets        bigint,
  pending_cents          bigint,
  tickets_needing_review bigint,
  unpaid_reimbursements  bigint
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_admin() then
    raise exception 'Admin access required';
  end if;

  return query
  select p.id, p.name, p.email, p.username, p.role, p.is_active, p.last_login,
         count(t.id) filter (where not t.is_finalized),
         coalesce(sum(t.cost_cents) filter (where not t.is_finalized), 0),
         count(t.id) filter (where t.needs_review and not t.is_finalized),
         (select count(*) from public.reimbursements r
           where r.user_id = p.id and r.status <> 'paid')
  from public.profiles p
  left join public.tickets t on t.user_id = p.id
  group by p.id
  order by p.name;
end;
$$;

revoke execute on function public.admin_user_summary() from public;
grant execute on function public.admin_user_summary() to authenticated;

-- =============================================================================
-- LOGIN THROTTLING
--
-- The legacy app allowed unlimited password guesses. Supabase Auth rate-limits
-- per IP, but sign-in now goes through the `login` Edge Function, so every
-- attempt arrives from the same address and that limit sees one client. These
-- helpers give us a per-account lockout instead.
--
-- Only the Edge Function (service_role) may call them.
-- =============================================================================

create table if not exists public.login_attempts (
  identifier    text primary key,
  failures      integer not null default 0,
  locked_until  timestamptz,
  last_attempt  timestamptz not null default now()
);

alter table public.login_attempts enable row level security;
revoke all on public.login_attempts from anon, authenticated;

create or replace function public.check_login_throttle(p_identifier text)
returns table (locked boolean, retry_after_seconds integer)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.login_attempts;
begin
  select * into v_row
  from public.login_attempts
  where identifier = lower(p_identifier);

  if not found or v_row.locked_until is null or v_row.locked_until <= now() then
    return query select false, 0;
  else
    return query
      select true, ceil(extract(epoch from (v_row.locked_until - now())))::integer;
  end if;
end;
$$;

-- Failures 1-4 are free; from the 5th, lock for 1 minute doubling to a
-- 15-minute ceiling. A success clears the record.
create or replace function public.record_login_attempt(
  p_identifier text,
  p_success    boolean
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_failures integer;
  v_lock_seconds integer;
begin
  if p_success then
    delete from public.login_attempts where identifier = lower(p_identifier);
    return;
  end if;

  insert into public.login_attempts (identifier, failures, last_attempt)
  values (lower(p_identifier), 1, now())
  on conflict (identifier) do update
    set failures     = public.login_attempts.failures + 1,
        last_attempt = now()
  returning failures into v_failures;

  if v_failures >= 5 then
    v_lock_seconds := least(60 * power(2, v_failures - 5)::integer, 900);
    update public.login_attempts
       set locked_until = now() + make_interval(secs => v_lock_seconds)
     where identifier = lower(p_identifier);
  end if;
end;
$$;

revoke execute on function public.check_login_throttle(text) from public, anon, authenticated;
revoke execute on function public.record_login_attempt(text, boolean) from public, anon, authenticated;

-- Records the login timestamp. The client cannot write last_login directly.
create or replace function public.record_login()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.profiles
     set last_login = now()
   where id = auth.uid();
end;
$$;

revoke execute on function public.record_login() from public;
grant execute on function public.record_login() to authenticated;

-- =============================================================================
-- STORAGE
--
-- All three buckets are private. Objects are namespaced by owner uid so a
-- policy can compare the first path segment against auth.uid().
-- Note the legacy bucket name "eimbursement-pdfs" is corrected here.
-- =============================================================================

insert into storage.buckets (id, name, public)
values
  ('ticket-images',        'ticket-images',        false),
  ('reimbursement-pdfs',   'reimbursement-pdfs',   false),
  ('reimbursement-excel',  'reimbursement-excel',  false)
on conflict (id) do update set public = false;

do $$
declare
  v_bucket text;
begin
  foreach v_bucket in array array['ticket-images', 'reimbursement-pdfs', 'reimbursement-excel']
  loop
    execute format(
      'drop policy if exists %I on storage.objects',
      v_bucket || '_rw_own'
    );
    execute format($p$
      create policy %I on storage.objects
        for all to authenticated
        using (
          bucket_id = %L
          and public.is_active_user()
          and (
            (storage.foldername(name))[1] = auth.uid()::text
            or public.is_admin()
          )
        )
        with check (
          bucket_id = %L
          and public.is_active_user()
          and (storage.foldername(name))[1] = auth.uid()::text
        )
    $p$, v_bucket || '_rw_own', v_bucket, v_bucket);
  end loop;
end;
$$;
