create or replace function public.laute_mail_admin(p_token text,p_action text default 'read',p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path=pg_catalog,laute_mail,pg_temp as $$
declare emails jsonb; c config; r jsonb; addr text; item record; job jobs;
begin
 if public.laute_check_session(p_token) is not true then raise exception 'Сеанс истёк'; end if;
 select * into c from config for update;
 select coalesce(jsonb_agg(territory->>'managerEmail'),'[]') into emails
 from public.laute_site_content s cross join lateral jsonb_array_elements(s.data->'territoryManagers') territory
 where s.id='published' and territory->>'active' is distinct from 'false';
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
     select from (select c.routes->>'main' v union all select jsonb_array_elements_text(emails) union all select value from jsonb_each_text(c.routes->'defaults')
       union all select f.value from jsonb_each(c.routes->'regions') a cross join lateral jsonb_each_text(a.value) f) x
     where lower(v)=addr) then raise exception 'Сначала сохраните адрес'; end if;
   if exists(select from jobs where source='test' and recipient=addr and created_at>now()-interval '1 minute') then raise exception 'Подождите минуту перед новой проверкой'; end if;
   insert into jobs(source,number,recipient,state) values('test','QA-'||left(gen_random_uuid()::text,8),addr,'queued') returning * into job;
 elsif p_action='retry' then
   update jobs set attempts=0,next_at=now(),state='queued',receipt=null
    where id=(p_data->>'id')::uuid and (state in ('failed','activation_required','unconfirmed') or state like 'rejected_%') returning * into job;
   if not found then raise exception 'Обновите список. Повтор для этого письма недоступен.'; end if;
 elsif p_action<>'read' then raise exception 'Неизвестная операция'; end if;
 return jsonb_build_object('territoryEmails',emails,'routes',c.routes,'revision',c.revision,'number',job.number,'ready',c.ready,
  'jobs',coalesce((select jsonb_agg(x) from (select id,source,number,recipient,state,created_at from jobs order by created_at desc limit 100) x),'[]'));
end $$;
revoke all on function public.laute_mail_admin from public;
grant execute on function public.laute_mail_admin to anon,authenticated;
