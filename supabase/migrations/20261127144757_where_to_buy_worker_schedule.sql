-- The random worker credential is never shipped to the browser or logged by this migration.
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;
create function laute_buy_private.wake_worker() returns bigint language plpgsql security definer
set search_path=laute_buy_private,pg_temp as $$
declare request_id bigint;
begin
 delete from sessions where expires_at<now();
 delete from rate_limits where window_at<now()-interval '1 day';
 if not exists(select 1 from outbox where (state='pending' and next_attempt<=now()) or (state='sending' and lease_until<now())) then return null; end if;
 select net.http_post(
  url:='https://sxaczlnytwavpzclqlvu.supabase.co/functions/v1/laute-buy-notifications',
  headers:=jsonb_build_object('Content-Type','application/json','x-laute-buy-worker',(select secret from worker_config where id)),
  body:='{}'::jsonb, timeout_milliseconds:=5000
 ) into request_id;
 return request_id;
end $$;
revoke all on function laute_buy_private.wake_worker() from public,anon,authenticated;
select cron.schedule('laute-buy-notifications','* * * * *',$$select laute_buy_private.wake_worker();$$);
