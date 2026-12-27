-- Mail RPCs intentionally omit public from their search path.
-- Resolve the session table independently of the caller's schema.
create or replace function public.laute_check_session(p_token text)
returns boolean language plpgsql security definer
set search_path = pg_catalog, pg_temp as $$
begin
  if p_token is null or trim(p_token) = '' then return false; end if;
  return exists (
    select 1 from public.laute_admin_sessions
    where token = p_token and expires_at > now()
  );
end;
$$;
