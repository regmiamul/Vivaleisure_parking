-- =============================================================================
-- Remove EXECUTE on the workflow functions from the anon role.
--
-- Supabase configures ALTER DEFAULT PRIVILEGES so that every function created
-- in `public` is automatically granted to anon, authenticated and service_role.
-- That default is applied on creation, so the `revoke execute ... from public`
-- in the schema migration did not remove it: PUBLIC and anon are separate
-- grants, and only the former was withdrawn.
--
-- The practical effect was small — each of these functions re-checks auth.uid()
-- or is_admin() and raises for an anonymous caller, which is what testing
-- showed ("Admin access required" rather than a permission error). But relying
-- on the body of a function to reject callers who should not have been able to
-- invoke it at all leaves nothing in reserve if one of those checks is ever
-- edited. Least privilege belongs at the grant.
--
-- authenticated keeps EXECUTE; the functions still do their own authorisation.
-- =============================================================================

do $$
declare
  v_signature text;
begin
  foreach v_signature in array array[
    'public.is_admin()',
    'public.is_active_user()',
    'public.record_login()',
    'public.admin_user_summary()',
    'public.finalize_reimbursement(uuid, uuid, date, date, text, text, text)',
    'public.delete_reimbursement(uuid)',
    'public.mark_reimbursement_paid(uuid, boolean)',
    'public.check_login_throttle(text)',
    'public.record_login_attempt(text, boolean)'
  ]
  loop
    execute format('revoke all on function %s from anon', v_signature);
  end loop;
end;
$$;

-- The throttle helpers are for the login Edge Function (service_role) only —
-- if a client could call record_login_attempt it could clear its own lockout.
revoke all on function public.check_login_throttle(text) from authenticated;
revoke all on function public.record_login_attempt(text, boolean) from authenticated;

-- Stop the same default privilege re-granting anon on anything added later.
alter default privileges in schema public revoke execute on functions from anon;
