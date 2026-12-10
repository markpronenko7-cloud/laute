
begin;
create table if not exists laute_service_private.worker_config (
  singleton boolean primary key check(singleton), proof text not null
);
insert into laute_service_private.worker_config values(true,encode(extensions.gen_random_bytes(32),'hex'))
on conflict do nothing;
revoke all on laute_service_private.worker_config from public,anon,authenticated;

create or replace function laute_service_private.wake_worker() returns bigint
language plpgsql security definer set search_path = laute_service_private, pg_temp as $$
begin
  if not exists(select 1 from outbox where state in ('pending','sending','accepted') and next_at<=now())
    and not exists(select 1 from uploads where created_at<now()-interval '1 hour')
    and not exists(select 1 from sessions where expires_at<now())
    and not exists(select 1 from limits where started<now()-interval '1 day') then return null; end if;
  return net.http_post(
    url:='https://sxaczlnytwavpzclqlvu.supabase.co/functions/v1/laute-service',
    headers:=jsonb_build_object('Content-Type','application/json','x-laute-service-worker',(select proof from worker_config)),
    body:='{}'::jsonb,timeout_milliseconds:=100000
  );
end $$;
revoke all on function laute_service_private.wake_worker() from public,anon,authenticated;
select cron.schedule('laute-service-notifications','* * * * *',$$select laute_service_private.wake_worker();$$);
commit;
