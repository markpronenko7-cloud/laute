create schema if not exists laute_mail;
revoke all on schema laute_mail from public, anon, authenticated;
create table laute_mail.jobs (
 id uuid primary key default gen_random_uuid(), source text not null, number text not null,
 recipient text not null, state text not null default 'waiting_config', attempts int not null default 0,
 next_at timestamptz default now(), receipt text, created_at timestamptz default now(),
 unique(source,number,recipient)
);
create table laute_mail.config (proof text not null default encode(extensions.gen_random_bytes(32),'hex'), ready boolean default false);
insert into laute_mail.config default values;
revoke all on all tables in schema laute_mail from public,anon,authenticated;

create function laute_mail.enqueue() returns trigger language plpgsql security definer
set search_path = pg_catalog, laute_mail, pg_temp as $$
declare
 settings jsonb; area text; city text; manager text; target text; ref text; origin text; rule jsonb;
begin
 select data into settings from public.laute_site_content where id='published';
 if tg_table_name='laute_portal_orders' then
   origin:='portal'; ref:=new.number::text;
   select m.profile->>'email' into manager from public.laute_portal_accounts a
   join public.laute_portal_accounts m on m.id=a.manager_id
   where a.id=new.account_id and m.active and m.deleted_at is null and m.role='manager';
 else
   origin:='catalog'; ref:=new.inquiry_number;
   area:=new.data#>>'{customer,region}';
   city:=regexp_replace(lower(trim(new.data#>>'{customer,city}')),'^(г\.|город|city|қ\.|қала)\s*','');
   select r into rule from jsonb_array_elements(settings->'territoryManagers') r
   cross join lateral (select exists(select from jsonb_array_elements_text(r->'cities') c where lower(trim(c))=city) exact_city) x
   where r->>'active' is distinct from 'false' and r->>'managerEmail' ~ '^[^ ,;@]+@[^ ,;@]+\.[^ ,;@]+$'
   and (exact_city or coalesce(r->>'region',case r->>'id' when 'terr_siberia' then 'siberia' when 'terr_moscow' then 'moscow' when 'terr_kazakhstan' then 'kz' end)=area)
   order by exact_city desc, r->>'id' limit 1;
   manager:=rule->>'managerEmail';
   update public.laute_order_inquiries set data=data || jsonb_build_object(
     'routing',jsonb_build_object('status',case when manager is null then 'pending_assignment' else 'assigned' end,
      'statusLabel',case when manager is null then 'Общий отдел' else 'Назначен менеджер' end,
      'territoryId',rule->>'id','territoryName',rule->>'territoryName','managerName',rule->>'managerName','managerEmail',manager),
     'emailNotification',jsonb_build_object('sent',false,'status','queued'))
   where inquiry_number=ref;
 end if;
 target:=coalesce(nullif(settings->'inquiryRouting'->'regions'->area->>'order',''),
   nullif(settings#>>'{inquiryRouting,defaults,order}',''),nullif(settings#>>'{inquiryRouting,fallbackEmail}',''));
 insert into jobs(source,number,recipient,state)
 select origin,ref,lower(trim(addr)),case when ready then 'queued' else 'waiting_config' end
 from unnest(array[manager,target]) addr cross join config
 where trim(addr) ~ '^[^[:space:],;@]+@[^[:space:],;@]+\.[^[:space:],;@]+$' on conflict do nothing;
 return new;
end $$;
create trigger order_notification after insert on public.laute_order_inquiries for each row execute function laute_mail.enqueue();
create trigger portal_notification after insert on public.laute_portal_orders for each row execute function laute_mail.enqueue();

create function public.laute_order_worker(proof text,configured boolean,job_id uuid default null,outcome text default null,receipt text default null)
returns jsonb language plpgsql security definer set search_path=pg_catalog,laute_mail,pg_temp as $$
declare j jobs; msg text;
begin
 if not exists(select from config c where c.proof=$1) then raise exception 'forbidden'; end if;
 update config set ready=configured where ready is distinct from configured;
 if job_id is not null then
   update jobs set state=case when outcome='retry' and attempts>=7 then 'failed' else outcome end,
     receipt=$5,next_at=case when outcome='retry' and attempts<7 then now()+interval '1 minute'*power(2,attempts) end
   where id=job_id and state='sending';
   return 'true';
 end if;
 if not configured then
   update jobs set state='waiting_config',next_at=now()+interval '5 minutes' where next_at<=now();
   return null;
 end if;
 select * into j from jobs where next_at<=now() order by next_at limit 1 for update skip locked;
 if not found then return null; end if;
 if j.source='portal' then
   select 'Заказ партнёра № '||j.number||E'\nПроверьте состав и контакты в кабинете LAUTE.' into msg
    from public.laute_portal_orders o join public.laute_portal_accounts a on a.id=o.account_id
    where o.number::text=j.number and o.status<>'cancelled' and a.deleted_at is null;
 else
   select 'Заявка из каталога '||j.number||E'\nОткройте раздел «Заявки» в панели LAUTE для просмотра состава и контактов.' into msg
    from public.laute_order_inquiries where inquiry_number=j.number and deleted_at is null;
 end if;
 if msg is null or j.attempts>=7 then
   update jobs set state='stopped',next_at=null where id=j.id;
   return null;
 end if;
 update jobs set state='sending',attempts=attempts+1,next_at=now()+interval '3 minutes' where id=j.id;
 return jsonb_build_object('id',j.id,'number',j.number,'message',msg,'recipient',j.recipient);
end $$;
revoke all on function public.laute_order_worker from public,anon,authenticated;
grant execute on function public.laute_order_worker to service_role;

create function laute_mail.wake() returns void language plpgsql security definer set search_path=pg_catalog,laute_mail,pg_temp as $$
begin
 if exists(select from jobs where next_at<=now()) or extract(minute from now())::int % 15=0 then
   perform net.http_post(url:='https://sxaczlnytwavpzclqlvu.supabase.co/functions/v1/laute-order-mail',
    headers:=jsonb_build_object('Content-Type','application/json','x-laute-order-worker',(select proof from config)),
    body:='{}'::jsonb,timeout_milliseconds:=100000);
 end if;
end $$;
revoke all on function laute_mail.wake() from public,anon,authenticated;
select cron.schedule('laute-order-notifications','* * * * *',$$select laute_mail.wake()$$);

create function public.laute_mail_status(p_token text) returns jsonb language plpgsql security definer
set search_path=pg_catalog,laute_mail,pg_temp as $$
begin
 if public.laute_check_session(p_token) is not true then raise exception 'forbidden'; end if;
 return jsonb_build_object('ready',(select ready from config),'jobs',coalesce((
  select jsonb_agg(row) from (select source,number,recipient,state,created_at from jobs order by created_at desc limit 100) row),'[]'));
end $$;
revoke all on function public.laute_mail_status from public;
grant execute on function public.laute_mail_status to anon,authenticated;
create function public.laute_publish_territories(p_token text,p_rules jsonb) returns jsonb language plpgsql security definer
set search_path=pg_catalog,pg_temp as $$
begin
 if public.laute_check_session(p_token) is not true then raise exception 'forbidden'; end if;
 if jsonb_typeof(p_rules) is distinct from 'array' or length(p_rules::text)>100000
 or exists(select from jsonb_array_elements(p_rules) r where jsonb_typeof(r->'cities') is distinct from 'array'
  or (r->>'active'='true' and coalesce(r->>'managerEmail','') !~ '^[^[:space:],;@]+@[^[:space:],;@]+\.[^[:space:],;@]+$')) then
  raise exception 'Проверьте правила и email менеджеров'; end if;
 update public.laute_site_content set data=jsonb_set(data,'{territoryManagers}',p_rules),updated_at=now() where id in ('published','draft');
 return jsonb_build_object('success',true);
end $$;
revoke all on function public.laute_publish_territories from public;
grant execute on function public.laute_publish_territories to anon,authenticated;
