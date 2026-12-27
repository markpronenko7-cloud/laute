create table laute_mail.leads (
 number text primary key default ('L-'||gen_random_uuid()::text),
 created_at timestamptz not null default now(), data jsonb not null, recipient text not null,
 channel text not null, sender text not null
);
revoke all on laute_mail.leads from public,anon,authenticated;
create index on laute_mail.leads(created_at desc);

create function public.laute_submit_lead(p_data jsonb) returns jsonb language plpgsql security definer
set search_path=pg_catalog,laute_mail,pg_temp as $$
declare
 settings jsonb; target text; ref text; kind text; area text; use_queue boolean;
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
 select data->'inquiryRouting' into settings from public.laute_site_content where id='published';
 target:=coalesce(nullif(settings->'regions'->area->>kind,''),nullif(settings->'defaults'->>kind,''),settings->>'fallbackEmail');
 if coalesce(target,'') !~ '^[^[:space:],;@]+@[^[:space:],;@]+\.[^[:space:],;@]+$' then raise exception 'Проверьте адрес получателя'; end if;
 select ready into use_queue from config;
 insert into leads(data,recipient,channel,sender) values(p_data-'recipient',target,case when use_queue then 'queue' else 'formsubmit' end,md5(ip)) returning number into ref;
 if use_queue then insert into jobs(source,number,recipient,state) values('lead',ref,target,'queued'); end if;
 return jsonb_build_object('success',true,'number',ref,'queued',use_queue,'recipient',target);
end $$;

create function public.laute_get_leads(p_token text,p_before timestamptz default null) returns jsonb language plpgsql security definer
set search_path=pg_catalog,laute_mail,pg_temp as $$
begin
 if public.laute_check_session(p_token) is not true then raise exception 'forbidden'; end if;
 return jsonb_build_object('leads',coalesce((select jsonb_agg(row) from (
 select number,created_at,data,recipient,channel from leads where p_before is null or created_at<p_before order by created_at desc limit 50
 ) row),'[]'));
end $$;
revoke all on function public.laute_submit_lead, public.laute_get_leads from public;
grant execute on function public.laute_submit_lead, public.laute_get_leads to anon,authenticated;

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
 if j.source='portal' then
   select 'Заказ партнёра № '||j.number||E'\nПроверьте состав и контакты в кабинете LAUTE.' into msg
    from public.laute_portal_orders o join public.laute_portal_accounts a on a.id=o.account_id
    where o.number::text=j.number and o.status<>'cancelled' and a.deleted_at is null;
 elsif j.source='lead' then
   select 'Обращение '||j.number||E'\nОткройте раздел «Заявки» → «Обращения с сайта» в панели LAUTE.' into msg
    from leads where number=j.number;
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
