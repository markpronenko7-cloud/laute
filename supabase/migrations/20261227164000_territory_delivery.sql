-- Keep the published territory rules editable from the orders panel.
update public.laute_site_content set data=jsonb_set(data,'{territoryManagers}',
'[
 {
  "id": "terr_tomsk",
  "region": "tomsk",
  "territoryName": "Томск",
  "managerName": "Томск",
  "managerEmail": "Tomsk@laute.Ltd",
  "cities": [
   "Томск",
   "Tomsk"
  ],
  "active": true
 },
 {
  "id": "terr_siberia",
  "region": "siberia",
  "territoryName": "Сибирь, кроме Томска",
  "managerName": "Сибирь, кроме Томска",
  "managerEmail": "finman@laute.ltd",
  "cities": [
   "Новосибирск",
   "Novosibirsk",
   "Омск",
   "Omsk",
   "Красноярск",
   "Krasnoyarsk",
   "Барнаул",
   "Barnaul",
   "Кемерово",
   "Kemerovo",
   "Новокузнецк",
   "Novokuznetsk",
   "Иркутск",
   "Irkutsk",
   "Бердск",
   "Абакан",
   "Горно-Алтайск",
   "Кызыл",
   "Норильск",
   "Братск",
   "Северск",
   "Ангарск",
   "Бийск"
  ],
  "active": true
 },
 {
  "id": "terr_kazakhstan",
  "region": "kz",
  "territoryName": "Весь Казахстан",
  "managerName": "Весь Казахстан",
  "managerEmail": "KZ@Laute.Ltd",
  "cities": [
   "Алматы",
   "Almaty",
   "Талдыкорган",
   "Конаев",
   "Каскелен",
   "Талгар",
   "Есик",
   "Астана",
   "Astana",
   "Нур-Султан",
   "Шымкент",
   "Караганда",
   "Актобе",
   "Тараз",
   "Павлодар",
   "Усть-Каменогорск",
   "Өскемен",
   "Oskemen",
   "Ust-Kamenogorsk",
   "Семей",
   "Атырау",
   "Костанай",
   "Кызылорда",
   "Уральск",
   "Петропавловск",
   "Актау",
   "Темиртау",
   "Туркестан",
   "Кокшетау"
  ],
  "active": true
 },
 {
  "id": "terr_world",
  "region": "*",
  "territoryName": "Остальной мир, включая Москву",
  "managerName": "Остальной мир, включая Москву",
  "managerEmail": "Pro_d@laute.ltd",
  "cities": [
   "Москва",
   "Moscow",
   "Санкт-Петербург",
   "Екатеринбург",
   "Казань",
   "Нижний Новгород",
   "Самара",
   "Ростов-на-Дону",
   "Краснодар",
   "Воронеж",
   "Пермь",
   "Уфа",
   "Челябинск",
   "Подольск",
   "Химки",
   "Мытищи"
  ],
  "active": true
 }
]'::jsonb),updated_at=now() where id in ('published','draft');
update laute_mail.config set routes=jsonb_set(routes,'{main}','"Pro_d@laute.ltd"'),revision=revision+1;

update laute_buy_private.points set
 data=data||patch,published_data=published_data||patch,revision=revision+1,updated_at=now()
 from (select '{"functions":["retail","wholesale","representative"],"hours":"Часы работы уточняйте по телефону"}'::jsonb patch) x
 where territory_id='oskemen' and data->>'address'='ул. Сатпаева, 39';

create or replace function laute_mail.match_territory(area text,town text)
returns jsonb language sql stable set search_path=pg_catalog,laute_mail,pg_temp as $$
 with candidates as (
 select r,n,exists(select from jsonb_array_elements_text(r->'cities') c
   where lower(trim(c))=regexp_replace(lower(trim(town)),'^(г\.|город|city|қ\.|қала)\s*','')) exact_city,
 case when lower(area)='almaty' then 'kz' else lower(area) end zone
 from public.laute_site_content s cross join lateral jsonb_array_elements(s.data->'territoryManagers') with ordinality t(r,n)
 where s.id='published' and r->>'active' is distinct from 'false'
 and r->>'managerEmail' ~ '^[^[:space:],;@]+@[^[:space:],;@]+\.[^[:space:],;@]+$')
 select r from candidates where (exact_city and (zone is null or zone not in ('kz','us','usa','cn','china','ae','uae') or r->>'region' in (zone,'*'))) or r->>'region' in (zone,'*')
 order by exact_city desc, (r->>'region'=zone) desc nulls last,n limit 1
$$;

create or replace function laute_mail.routed_email(kind text,area text,town text)
returns text language sql stable set search_path=pg_catalog,laute_mail,pg_temp as $$
 select coalesce(nullif(routes->'regions'->(r->>'region')->>kind,''),
   case when r is null or r->>'region'='*' and lower(area)<>'siberia' then nullif(routes->'regions'->lower(area)->>kind,'') end,nullif(routes->'defaults'->>kind,''),
   r->>'managerEmail',routes->>'main')
 from config cross join lateral match_territory(area,town) r
$$;

create or replace function laute_mail.enqueue() returns trigger language plpgsql security definer
set search_path = pg_catalog, laute_mail, pg_temp as $$
declare
 area text; city text; manager text; target text; ref text; origin text; rule jsonb;
begin
 if tg_table_name='laute_portal_orders' then
   origin:='portal'; ref:=new.number::text;
   select m.profile->>'email' into manager from public.laute_portal_accounts a
   join public.laute_portal_accounts m on m.id=a.manager_id
   where a.id=new.account_id and m.active and m.deleted_at is null and m.role='manager';
 else
   origin:='catalog'; ref:=new.inquiry_number;
   area:=new.data#>>'{customer,region}';
   city:=new.data#>>'{customer,city}';
   rule:=match_territory(area,city);
   manager:=routed_email('order',area,city);
   update public.laute_order_inquiries set data=data || jsonb_build_object(
     'routing',jsonb_build_object('status',case when manager is null then 'pending_assignment' else 'assigned' end,
      'statusLabel',case when manager is null then 'Общий отдел' else 'Назначен менеджер' end,
      'territoryId',rule->>'id','territoryName',rule->>'territoryName','managerName',rule->>'managerName','managerEmail',manager),
     'emailNotification',jsonb_build_object('sent',false,'status','queued'))
   where inquiry_number=ref;
 end if;
 if origin='portal' then
   select profile->>'country' into area from public.laute_portal_accounts where id=new.account_id;
   select coalesce(nullif(routes->'defaults'->>'portal',''),case when manager is null then routed_email('portal',area,null) end)
   into target from config;
 end if;
 insert into jobs(source,number,recipient,state)
 select origin,ref,lower(trim(addr)),case when ready then 'queued' else 'waiting_config' end
 from unnest(array[manager,target]) addr cross join config
 where trim(addr) ~ '^[^[:space:],;@]+@[^[:space:],;@]+\.[^[:space:],;@]+$' on conflict do nothing;
 return new;
end $$;

-- A store enquiry is saved in its original CMS inbox. Email deliveries use
-- the shared journal. Dedicated webhooks remain the responsibility of the buy worker.
create or replace function laute_mail.buy_notification() returns trigger language plpgsql security definer
set search_path=pg_catalog,laute_mail,pg_temp as $$
declare q laute_buy_private.recipients; ref text; area text; town text;
begin
 select * into q from laute_buy_private.recipients where id=new.recipient_id;
 select number,case when country='RU' and source like '%:siberia' then 'siberia' else country end,city into ref,area,town from laute_buy_private.requests where id=new.request_id;
 insert into jobs(source,number,recipient,state)
 select 'buy',ref,lower(trim(a)),'queued' from unnest(array[routed_email('buy',area,town),
  case when q.channel='email' then q.notification_address end]) a where nullif(trim(a),'') is not null
 on conflict do nothing;
 if q.channel in ('cms','email') then new.state:='cms'; end if;
 return new;
end $$;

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
 target:=routed_email(kind,area,p_data->>'city');
 if coalesce(target,'') !~ '^[^[:space:],;@]+@[^[:space:],;@]+\.[^[:space:],;@]+$' then raise exception 'Проверьте адрес получателя'; end if;
 insert into leads(data,recipient,channel,sender) values(p_data-'recipient',target,'queue',md5(ip)) returning number into ref;
 insert into jobs(source,number,recipient,state) values('lead',ref,target,'queued');
 return jsonb_build_object('success',true,'number',ref,'queued',true);
end $$;
