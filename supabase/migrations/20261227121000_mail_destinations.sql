-- Only the password-protected CMS can read or update internal destinations.
alter table laute_mail.config add column routes jsonb not null default '{}', add column revision integer not null default 1;
update laute_mail.config set routes=(
 select jsonb_build_object('main',data#>>'{inquiryRouting,defaults,order}',
 'regions',coalesce(data#>'{inquiryRouting,regions}','{}'::jsonb),
 'defaults',jsonb_strip_nulls(jsonb_build_object(
 'partner',nullif(data#>>'{inquiryRouting,defaults,partner}',data#>>'{inquiryRouting,defaults,order}'),
 'service',nullif(data#>>'{inquiryRouting,defaults,service}',data#>>'{inquiryRouting,defaults,order}'))))
 from public.laute_site_content where id='published');

create function laute_mail.destination(kind text, area text default null)
returns text language sql stable set search_path=pg_catalog,laute_mail,pg_temp as $$
 select coalesce(nullif(routes->'regions'->area->>kind,''),nullif(routes->'defaults'->>kind,''),routes->>'main') from config
$$;

create function public.laute_mail_admin(p_token text,p_action text default 'read',p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path=pg_catalog,laute_mail,pg_temp as $$
declare c config; r jsonb; addr text; item record; job jobs;
begin
 if public.laute_check_session(p_token) is not true then raise exception 'Сеанс истёк'; end if;
 select * into c from config for update;
 if p_action='save' then
   if (p_data->>'revision')::int is distinct from c.revision then raise exception 'Настройки изменились. Обновите список.'; end if;
   r:=p_data->'routes';
   if length(r::text)>12000 or jsonb_typeof(r->'defaults') is distinct from 'object'
    or jsonb_typeof(r->'regions') is distinct from 'object' or coalesce(r->>'main','')=''
    or r - 'main' - 'defaults' - 'regions' <> '{}' then raise exception 'Проверьте основной адрес и настройки'; end if;
   for item in select key,value from jsonb_each_text(r->'defaults')
      union all select f.key,f.value from jsonb_each(r->'regions') a cross join lateral jsonb_each_text(a.value) f
      union all select 'order',r->>'main'
   loop
    if item.key not in ('order','portal','partner','service','buy') or item.value is null
       or length(item.value)>254 or (item.value<>'' and item.value !~ '^[^[:space:],;@<>]+@[^[:space:],;@<>]+\.[^[:space:],;@<>]+$')
     then raise exception 'Укажите один корректный email в каждом поле'; end if;
   end loop;
   update config set routes=r,revision=revision+1 returning * into c;
 elsif p_action='test' then
   addr:=lower(trim(p_data->>'email'));
   if coalesce(addr,'')='' or not exists(
     select from (select c.routes->>'main' v union all select value from jsonb_each_text(c.routes->'defaults')
       union all select f.value from jsonb_each(c.routes->'regions') a cross join lateral jsonb_each_text(a.value) f) x
     where lower(v)=addr) then raise exception 'Сначала сохраните адрес'; end if;
   if exists(select from jobs where source='test' and recipient=addr and created_at>now()-interval '1 minute') then raise exception 'Подождите минуту перед новой проверкой'; end if;
   insert into jobs(source,number,recipient,state) values('test','QA-'||left(gen_random_uuid()::text,8),addr,'queued') returning * into job;
 elsif p_action='retry' then
   update jobs set attempts=0,next_at=now(),state='queued',receipt=null
    where id=(p_data->>'id')::uuid and (state in ('failed','activation_required','unconfirmed') or state like 'rejected_%') returning * into job;
   if not found then raise exception 'Обновите список. Повтор для этого письма недоступен.'; end if;
 elsif p_action<>'read' then raise exception 'Неизвестная операция'; end if;
 return jsonb_build_object('routes',c.routes,'revision',c.revision,'number',job.number,'ready',c.ready,
  'jobs',coalesce((select jsonb_agg(x) from (select id,source,number,recipient,state,created_at from jobs order by created_at desc limit 100) x),'[]'));
end $$;
revoke all on function public.laute_mail_admin from public;
grant execute on function public.laute_mail_admin to anon,authenticated;

create or replace function laute_mail.enqueue() returns trigger language plpgsql security definer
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
 target:=destination(case when origin='portal' then 'portal' else 'order' end,area);
 insert into jobs(source,number,recipient,state)
 select origin,ref,lower(trim(addr)),case when ready then 'queued' else 'waiting_config' end
 from unnest(array[manager,target]) addr cross join config
 where trim(addr) ~ '^[^[:space:],;@]+@[^[:space:],;@]+\.[^[:space:],;@]+$' on conflict do nothing;
 return new;
end $$;

-- A store enquiry is saved in its original CMS inbox. Email deliveries use
-- the shared journal. Dedicated webhooks remain the responsibility of the buy worker.
create function laute_mail.buy_notification() returns trigger language plpgsql security definer
set search_path=pg_catalog,laute_mail,pg_temp as $$
declare q laute_buy_private.recipients; ref text;
begin
 select * into q from laute_buy_private.recipients where id=new.recipient_id;
 select number into ref from laute_buy_private.requests where id=new.request_id;
 insert into jobs(source,number,recipient,state)
 select 'buy',ref,lower(trim(a)),'queued' from unnest(array[destination('buy'),
  case when q.channel='email' then q.notification_address end]) a where nullif(trim(a),'') is not null
 on conflict do nothing;
 if q.channel in ('cms','email') then new.state:='cms'; end if;
 return new;
end $$;
create trigger mail_buy before insert on laute_buy_private.outbox for each row execute function laute_mail.buy_notification();

create or replace function public.laute_submit_lead(p_data jsonb) returns jsonb language plpgsql security definer
set search_path=pg_catalog,laute_mail,pg_temp as $$
declare
 target text; ref text; kind text; area text;
 ip text:=coalesce(nullif(current_setting('request.headers',true),'')::jsonb->>'x-real-ip','shared');
begin
 if jsonb_typeof(p_data) is distinct from 'object' or length(p_data::text)>16000 or
 greatest(length(p_data->>'phone'),length(p_data->>'email'),length(p_data->>'contact'),0)<3 then
   raise exception 'Укажите телефон или email для связи'; end if;
 perform pg_advisory_xact_lock(hashtext(ip));
 if (select count(*) from leads where sender=md5(ip) and created_at>now()-interval '10 minutes')>=15 then
   raise exception 'Слишком много заявок. Повторите позже.'; end if;
 kind:=case when p_data->>'source' ilike '%service%' then 'service' else 'partner' end;
 area:=p_data->>'region';
 target:=destination(kind,area);
 if coalesce(target,'') !~ '^[^[:space:],;@]+@[^[:space:],;@]+\.[^[:space:],;@]+$' then raise exception 'Проверьте адрес получателя'; end if;
 insert into leads(data,recipient,channel,sender) values(p_data-'recipient',target,'queue',md5(ip)) returning number into ref;
 insert into jobs(source,number,recipient,state) values('lead',ref,target,'queued');
 return jsonb_build_object('success',true,'number',ref,'queued',true);
end $$;

create or replace function public.laute_order_worker(proof text,configured boolean,job_id uuid default null,outcome text default null,receipt text default null)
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
 if j.source='test' then
   msg:='Проверка почты LAUTE '||j.number||E'\nЭтот адрес получает уведомления сайта. Письмо не является заказом.';
 elsif j.source='warranty' then
   select 'Сервисное обращение '||j.number||E'\nhttps://markpronenko7-cloud.github.io/laute/admin?service_request='||id::text into msg from laute_service_private.requests where laute_service_private.number(seq)=j.number;
 elsif j.source='buy' then
   select 'Запрос «Где купить» '||j.number||E'\nhttps://markpronenko7-cloud.github.io/laute/admin?buy_request='||id::text into msg from laute_buy_private.requests where number=j.number;
 elsif j.source='portal' then
   select 'Заказ партнёра № '||j.number||E'\nПроверьте состав и контакты в кабинете LAUTE.\nhttps://markpronenko7-cloud.github.io/laute/account' into msg
    from public.laute_portal_orders o join public.laute_portal_accounts a on a.id=o.account_id
    where o.number::text=j.number and o.status<>'cancelled' and a.deleted_at is null;
 elsif j.source='lead' then
   select 'Обращение '||j.number||E'\nОткройте раздел «Заявки» → «Обращения с сайта» в панели LAUTE.\nhttps://markpronenko7-cloud.github.io/laute/admin' into msg
    from leads where number=j.number;
 else
   select 'Заявка из каталога '||j.number||E'\nОткройте раздел «Заявки» в панели LAUTE для просмотра состава и контактов.\nhttps://markpronenko7-cloud.github.io/laute/admin' into msg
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

-- The service Edge worker calls this adapter only when Resend is unavailable.
create function public.laute_service_mail(p_action text,p_token text default null,p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path=pg_catalog,laute_mail,pg_temp as $$
declare ref text; addr text; actual jobs;
begin
 if p_action='available' then return jsonb_build_object('ready', (select ready from config)); end if;
 select laute_service_private.number(r.seq),o.address into ref,addr
 from laute_service_private.outbox o join laute_service_private.requests r on r.id=o.request_id
 where o.id=(p_data->>'id')::uuid and o.lease=(p_data->>'lease')::uuid;
 if not found then raise exception 'stale job'; end if;
 if p_action='send' then
   insert into jobs(source,number,recipient,state)
   select 'warranty',ref,lower(trim(a)),'queued' from unnest(array[addr,destination('service')]) a
    where nullif(trim(a),'') is not null on conflict do nothing;
 elsif p_action<>'poll' then raise exception 'invalid action'; end if;
 select * into actual from jobs where source='warranty' and number=ref and recipient=lower(trim(addr));
 return jsonb_build_object('state',actual.state,'id',actual.id);
end $$;
revoke all on function public.laute_service_mail from public,anon,authenticated;
grant execute on function public.laute_service_mail to service_role;
