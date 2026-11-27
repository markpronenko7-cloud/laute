-- Geography, public points, internal routing and customer data are deliberately separate.
-- Only the narrow RPCs below are exposed; no table in this schema is a public API.
create schema if not exists laute_buy_private;
revoke all on schema laute_buy_private from public, anon, authenticated;
create table laute_buy_private.territories (
 id text primary key, kind text not null check(kind in ('country','region','city')),
 parent_id text references laute_buy_private.territories(id), country text not null,
 names jsonb not null, aliases text[] not null default '{}', active boolean not null default true,
 revision integer not null default 1, updated_at timestamptz not null default now()
);
create index buy_territory_parent on laute_buy_private.territories(parent_id);
create table laute_buy_private.recipients (
 id uuid primary key default gen_random_uuid(), name text not null,
 public_label jsonb not null default '{}', active boolean not null default true,
 absent boolean not null default false, substitute_id uuid references laute_buy_private.recipients(id),
 channel text not null default 'cms' check(channel in ('cms','email','webhook')),
 notification_address text not null default '', revision integer not null default 1,
 updated_at timestamptz not null default now()
);
create index buy_recipient_substitute on laute_buy_private.recipients(substitute_id);
create table laute_buy_private.rules (
 id uuid primary key default gen_random_uuid(), type text not null check(type in ('retail','wholesale','partnership')),
 territory_id text references laute_buy_private.territories(id),
 recipient_id uuid not null references laute_buy_private.recipients(id), active boolean not null default true,
 revision integer not null default 1, updated_at timestamptz not null default now()
);
create unique index buy_one_active_rule on laute_buy_private.rules(type,coalesce(territory_id,'*')) where active;
create index buy_rules_recipient on laute_buy_private.rules(recipient_id);
create table laute_buy_private.points (
 id uuid primary key default gen_random_uuid(), territory_id text not null references laute_buy_private.territories(id),
 kind text not null check(kind in ('store','office','warehouse','factory')),
 status text not null default 'draft' check(status in ('draft','published','hidden','archived')),
 data jsonb not null default '{}', published_data jsonb,
 revision integer not null default 1, updated_at timestamptz not null default now()
);
create index buy_points_territory on laute_buy_private.points(territory_id,status);
create table laute_buy_private.staff (
 id uuid primary key default gen_random_uuid(), name text not null, role text not null check(role in ('admin','editor','manager','supervisor')),
 territories text[] not null default '{}', recipient_id uuid references laute_buy_private.recipients(id),
 password_hash text, active boolean not null default true, revision integer not null default 1,
 updated_at timestamptz not null default now()
);
create index buy_staff_recipient on laute_buy_private.staff(recipient_id);
create table laute_buy_private.sessions (
 token_hash text primary key, staff_id uuid not null references laute_buy_private.staff(id), expires_at timestamptz not null
);
create index buy_sessions_staff on laute_buy_private.sessions(staff_id);
create sequence laute_buy_private.request_number;
create table laute_buy_private.requests (
 id uuid primary key default gen_random_uuid(), number text not null unique default ('LB-'||lpad(nextval('laute_buy_private.request_number')::text,8,'0')),
 idempotency_key uuid not null unique, payload_hash text not null,
 country text not null, city text not null, type text not null check(type in ('retail','wholesale','partnership')),
 sku text not null default '', model text not null default '', product_url text not null default '',
 channel text not null check(channel in ('phone','email')), contact text not null, company text not null default '', comment text not null default '',
 language text not null check(language in ('ru','kz','en')), source text not null,
 snapshot jsonb not null, assigned_recipient uuid not null references laute_buy_private.recipients(id),
 status text not null default 'new' check(status in ('new','in_progress','closed')),
 outcome text check(outcome in ('purchase','partner','delivery_unavailable','other')),
 revision integer not null default 1, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check((status='closed')=(outcome is not null))
);
create index buy_requests_assignee on laute_buy_private.requests(assigned_recipient,created_at desc);
create index buy_requests_geography on laute_buy_private.requests(country,created_at desc);
create index buy_requests_contact on laute_buy_private.requests(payload_hash,created_at desc);
create table laute_buy_private.events (
 id uuid primary key default gen_random_uuid(), request_id uuid not null references laute_buy_private.requests(id),
 kind text not null, actor text not null, data jsonb not null default '{}', created_at timestamptz not null default now()
);
create index buy_events_request on laute_buy_private.events(request_id,created_at);
create table laute_buy_private.outbox (
 id uuid primary key default gen_random_uuid(), request_id uuid not null references laute_buy_private.requests(id),
 recipient_id uuid not null references laute_buy_private.recipients(id),
 state text not null default 'pending' check(state in ('pending','sending','delivered','failed','cms')),
 attempts integer not null default 0, next_attempt timestamptz not null default now(), lease_until timestamptz,
 lease_token uuid, error text, created_at timestamptz not null default now()
);
create index buy_outbox_due on laute_buy_private.outbox(next_attempt) where state in ('pending','sending');
create index buy_outbox_request on laute_buy_private.outbox(request_id);
create index buy_outbox_recipient on laute_buy_private.outbox(recipient_id);
create table laute_buy_private.audit (
 id bigint generated always as identity primary key, entity text not null, entity_id text not null,
 actor text not null, before_data jsonb, after_data jsonb, created_at timestamptz not null default now()
);
create table laute_buy_private.rate_limits (key text primary key, attempts integer not null, window_at timestamptz not null);

do $$ declare t record; begin
 for t in select tablename from pg_tables where schemaname='laute_buy_private' loop
  execute format('alter table laute_buy_private.%I enable row level security',t.tablename);
 end loop;
end $$;

create function laute_buy_private.norm(value text) returns text language sql immutable set search_path='' as $$
 select lower(regexp_replace(trim(replace(coalesce(value,''),'ё','е')),'[[:space:]]+',' ','g'))
$$;
create function laute_buy_private.valid_names(value jsonb,required boolean default false) returns boolean language sql immutable set search_path='' as $$
 select coalesce(jsonb_typeof(value)='object'
  and not exists(select 1 from jsonb_each(case when jsonb_typeof(value)='object' then value else '{}'::jsonb end) n
   where n.key not in ('ru','kz','en') or jsonb_typeof(n.value)<>'string' or length(n.value#>>'{}')>250)
  and (not required or not exists(select 1 from unnest(array['ru','kz','en']) lang where length(trim(coalesce(value->>lang,'')))=0)),false)
$$;
create function laute_buy_private.actor(token text) returns jsonb language plpgsql security definer
set search_path=laute_buy_private,public,extensions,pg_temp as $$
declare a jsonb;
begin
 if public.laute_check_session(token) then
  return jsonb_build_object('id','admin:'||left(encode(digest(token,'sha256'),'hex'),12),'role','admin','name','Администратор LAUTE');
 end if;
 select jsonb_build_object('id',s.id,'role',s.role,'name',s.name,'territories',s.territories,'recipient_id',s.recipient_id)
 into a from sessions x join staff s on s.id=x.staff_id
 where x.token_hash=encode(digest(token,'sha256'),'hex') and x.expires_at>now() and s.active;
 return a;
end $$;
create function laute_buy_private.in_scope(actor jsonb, territory text) returns boolean language sql stable set search_path=laute_buy_private,pg_temp as $$
 with recursive chain as (
 select id,parent_id from territories where id=territory
 union all select t.id,t.parent_id from territories t join chain c on c.parent_id=t.id
 ) select coalesce(actor->>'role'='admin' or exists(select 1 from chain where actor->'territories' ? id),false)
$$;
create function laute_buy_private.can_read(actor jsonb, r laute_buy_private.requests) returns boolean language sql stable set search_path='' as $$
 select coalesce(actor->>'role'='admin'
  or (actor->>'role'='manager' and actor->>'recipient_id'=r.assigned_recipient::text)
  or (actor->>'role'='supervisor' and exists(select 1 from jsonb_array_elements_text(actor->'territories') t where r.snapshot->'path' ? t)),false)
$$;
create function laute_buy_private.route(country_id text, city_name text, request_type text) returns jsonb
language plpgsql stable set search_path=laute_buy_private,pg_temp as $$
declare city_row territories; region_row territories; match_count integer; picked record; ids text[]; has_store boolean; has_office boolean;
begin
 if not exists(select 1 from territories where id=country_id and kind='country' and active) then raise exception 'Выбери страну / Select a country'; end if;
 if request_type not in ('retail','wholesale','partnership') or request_type is null then raise exception 'Некорректный тип запроса'; end if;
 select count(*) into match_count from territories t where t.country=country_id and t.active and t.kind='city'
 and (exists(select 1 from jsonb_each_text(t.names) n where norm(n.value)=norm(city_name)) or exists(select 1 from unnest(t.aliases) a where norm(a)=norm(city_name)));
 if match_count=1 then
  select * into city_row from territories t where t.country=country_id and t.active and t.kind='city'
  and (exists(select 1 from jsonb_each_text(t.names) n where norm(n.value)=norm(city_name)) or exists(select 1 from unnest(t.aliases) a where norm(a)=norm(city_name)));
  select * into region_row from territories where id=city_row.parent_id and kind='region' and active;
 end if;
 ids:=array_remove(array[city_row.id,region_row.id,country_id],null);
 select r.id rule_id,r.territory_id,r.recipient_id original_recipient, coalesce(s.id,case when q.active and not q.absent then q.id end) recipient_id,
 coalesce(s.name,q.name) name,coalesce(s.public_label,q.public_label) public_label into picked
 from rules r join recipients q on q.id=r.recipient_id
 left join recipients s on (not q.active or q.absent) and s.id=q.substitute_id and s.active and not s.absent
 where r.active and r.type=request_type and (r.territory_id=any(ids) or r.territory_id is null)
 and (s.id is not null or (q.active and not q.absent))
 order by case when r.territory_id=city_row.id then 0 when r.territory_id=region_row.id then 1 when r.territory_id=country_id then 2 else 3 end limit 1;
 if picked.recipient_id is null then raise exception 'Очередь временно недоступна. Попробуй позже.'; end if;
 select exists(select 1 from points where territory_id=city_row.id and status='published' and kind='store' and published_data->'functions' ? 'retail'),
 exists(select 1 from points where territory_id=city_row.id and status='published' and kind='office' and published_data->'functions' ? 'representative')
 into has_store,has_office;
 return jsonb_build_object('city_id',city_row.id,'city_names',city_row.names,'region_id',region_row.id,'region_names',region_row.names,'country',country_id,'path',to_jsonb(ids),
  'rule_id',picked.rule_id,'level',coalesce(picked.territory_id,'international'),'recipient_id',picked.recipient_id,
  'original_recipient',picked.original_recipient,'recipient_name',picked.name,'public_label',picked.public_label,
  'has_store',has_store,'has_representative',has_office);
end $$;

create function laute_buy_private.validate_config() returns void language plpgsql set search_path=laute_buy_private,pg_temp as $$
begin
 -- Called with a transaction-wide advisory lock: no concurrent removal of the last fallback.
 if exists(select 1 from unnest(array['retail','wholesale','partnership']) typ where not exists(
  select 1 from rules r join recipients q on q.id=r.recipient_id
  left join recipients s on s.id=q.substitute_id and s.active and not s.absent
  where r.type=typ and r.territory_id is null and r.active and ((q.active and not q.absent) or s.id is not null)
 )) then raise exception 'Для каждого типа нужна действующая международная очередь. Сначала назначь замену.'; end if;
end $$;

create function public.laute_buy_login(p_password text) returns jsonb language plpgsql security definer
set search_path=laute_buy_private,public,extensions,pg_temp as $$
declare s staff; k text; n integer; token text; headers jsonb; result jsonb;
begin
 headers:=coalesce(nullif(current_setting('request.headers',true),'')::jsonb,'{}');
 k:='login:'||encode(digest(coalesce(headers->>'x-real-ip',split_part(headers->>'x-forwarded-for',',',1),'shared'),'sha256'),'hex');
 insert into rate_limits values(k,1,now()) on conflict(key) do update set
 attempts=case when rate_limits.window_at<now()-interval '15 minutes' then 1 else rate_limits.attempts+1 end,
 window_at=case when rate_limits.window_at<now()-interval '15 minutes' then now() else rate_limits.window_at end returning attempts into n;
 if n>10 then return jsonb_build_object('success',false,'error','Слишком много попыток. Повтори через 15 минут.'); end if;
 if length(coalesce(p_password,'')) between 12 and 200 then
  select * into s from staff where active and password_hash is not null and password_hash=crypt(p_password,password_hash) limit 1;
 end if;
 if s.id is not null then
  token:=encode(gen_random_bytes(32),'hex');
  insert into sessions values(encode(digest(token,'sha256'),'hex'),s.id,now()+interval '12 hours');
  delete from rate_limits where key=k;
  return jsonb_build_object('success',true,'token',token,'session',jsonb_build_object('id',s.id,'role','buy_'||s.role,'title',s.name));
 end if;
 -- Leave the existing master password hash, sessions and lockout implementation untouched.
 result:=public.laute_login(p_password,null);
 if result->>'success'='true' then delete from rate_limits where key=k; end if;
 return result;
end $$;

create function public.laute_buy(p_action text,p_token text default null,p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=laute_buy_private,public,extensions,pg_temp as $$
declare a jsonb; v jsonb; result jsonb; old jsonb; item jsonb; r requests; q recipients; pt points; t territories;
 rid uuid; route_result jsonb; key_id uuid; fingerprint text; num integer; allowed boolean; role_name text;
 country_id text; city_name text; typ text; channel_name text; contact_value text; sid text; ids text[];
begin
 if jsonb_typeof(p_data) is distinct from 'object' or octet_length(p_data::text)>40000 then raise exception 'Некорректные данные'; end if;
 if p_action in ('directory','contacts') then
  select jsonb_agg(jsonb_build_object('id',id,'kind',kind,'parent_id',parent_id,'country',country,'names',names,'aliases',aliases) order by id)
  into result from territories where active;
  if p_action='contacts' then return jsonb_build_object('success',true,'territories',coalesce(result,'[]'),'points',coalesce((select jsonb_agg(jsonb_build_object('id',id,'territory_id',territory_id,'kind',kind,'data',published_data)) from points where status='published'),'[]')); end if;
  return jsonb_build_object('success',true,'territories',coalesce(result,'[]'));
 end if;
 if p_action in ('search','submit') then
  country_id:=p_data->>'country'; city_name:=trim(p_data->>'city'); typ:=p_data->>'type';
  if city_name is null or length(city_name)<1 or length(city_name)>160 then raise exception 'Укажи город (до 160 символов)'; end if;
  if p_action='search' then
   route_result:=route(country_id,city_name,typ);
   select jsonb_agg(jsonb_build_object('id',id,'territory_id',territory_id,'kind',kind,'data',published_data) order by published_data->>'name')
   into result from points where territory_id=route_result->>'city_id' and status='published' and kind='store' and published_data->'functions' ? 'retail';
   return jsonb_build_object('success',true,'stores',coalesce(result,'[]'),'has_representative',route_result->'has_representative',
    'international',route_result->>'level'='international','team',route_result->'public_label','city_id',route_result->'city_id');
  end if;
  channel_name:=p_data->>'channel'; contact_value:=trim(p_data->>'contact');
  if p_data->>'consent' is distinct from 'true' then raise exception 'Подтверди согласие на обработку данных'; end if;
  if channel_name not in ('email','phone') or channel_name is null or contact_value is null or length(contact_value)>250 then raise exception 'Укажи канал ответа'; end if;
  if (channel_name='email' and contact_value!~'^[^[:space:]@,;]+@[^[:space:]@,;]+\.[^[:space:]@,;]+$')
   or (channel_name='phone' and (contact_value!~'^[+0-9 ()-]+$' or length(regexp_replace(contact_value,'[^0-9]','','g')) not between 7 and 18)) then raise exception 'Проверь телефон или email'; end if;
  if p_data->>'language' not in ('ru','kz','en') or p_data->>'language' is null then raise exception 'Некорректный язык'; end if;
  if length(coalesce(p_data->>'sku',''))>100 or length(coalesce(p_data->>'model',''))>250 or length(coalesce(p_data->>'comment',''))>3000
   or length(coalesce(p_data->>'company',''))>250 or length(coalesce(p_data->>'source',''))>200 or length(coalesce(p_data->>'product_url',''))>2000 then raise exception 'Слишком длинное поле'; end if;
  if typ='wholesale' and length(trim(coalesce(p_data->>'company','')))=0 then raise exception 'Укажи компанию'; end if;
  if coalesce(p_data->>'product_url','')<>'' and p_data->>'product_url'!~'^https?://' then raise exception 'Некорректная ссылка на товар'; end if;
  key_id:=(p_data->>'idempotency_key')::uuid;
  if key_id is null then raise exception 'Нет ключа отправки'; end if;
  fingerprint:=encode(digest((p_data-'idempotency_key')::text,'sha256'),'hex');
  perform pg_advisory_xact_lock(hashtextextended(key_id::text,1));
  select * into r from requests where idempotency_key=key_id;
  if r.id is not null then
   if r.payload_hash<>fingerprint then raise exception 'Форма изменилась. Используй новую отправку.'; end if;
   return jsonb_build_object('success',true,'number',r.number,'channel',r.channel);
  end if;
  -- Rate limit only new requests; retries must be able to recover a saved number.
  perform pg_advisory_xact_lock(hashtextextended(lower(contact_value),2));
  if (select count(*) from requests where contact=contact_value and created_at>now()-interval '1 hour')>=10 then raise exception 'Слишком много заявок. Повтори позже.'; end if;
  sid:='submit:'||encode(digest(coalesce(nullif(current_setting('request.headers',true),'')::jsonb->>'x-real-ip',split_part(nullif(current_setting('request.headers',true),'')::jsonb->>'x-forwarded-for',',',1),'shared'),'sha256'),'hex');
  insert into rate_limits values(sid,1,now()) on conflict(key) do update set
   attempts=case when rate_limits.window_at<now()-interval '15 minutes' then 1 else rate_limits.attempts+1 end,
   window_at=case when rate_limits.window_at<now()-interval '15 minutes' then now() else rate_limits.window_at end returning attempts into num;
  if num>30 then raise exception 'Слишком много обращений. Повтори через 15 минут.'; end if;
  route_result:=route(country_id,city_name,typ);
  insert into requests(idempotency_key,payload_hash,country,city,type,sku,model,product_url,channel,contact,company,comment,language,source,snapshot,assigned_recipient)
  values(key_id,fingerprint,country_id,city_name,typ,coalesce(p_data->>'sku',''),coalesce(p_data->>'model',''),coalesce(p_data->>'product_url',''),channel_name,contact_value,
   coalesce(p_data->>'company',''),coalesce(p_data->>'comment',''),p_data->>'language',coalesce(p_data->>'source','where-to-buy'),
   route_result||jsonb_build_object('consent_version','2026-11-27','consent_at',now(),'country_names',(select names from territories where id=country_id)),(route_result->>'recipient_id')::uuid) returning * into r;
  insert into events(request_id,kind,actor,data) values(r.id,'created','visitor',jsonb_build_object('number',r.number,'route',route_result));
  insert into outbox(request_id,recipient_id) values(r.id,r.assigned_recipient);
  return jsonb_build_object('success',true,'number',r.number,'channel',r.channel);
 end if;
 a:=actor(p_token);
 if p_action='session' then return jsonb_build_object('success',true,'valid',a is not null,'session',case when a is not null then jsonb_build_object('id',a->>'id','role',case when a->>'role'='admin' and a->>'id' like 'admin:%' then 'admin' else 'buy_'||(a->>'role') end,'title',a->>'name') end); end if;
 if a is null then raise exception using errcode='28000',message='Войди в панель управления'; end if;
 role_name:=a->>'role';
 if p_action='logout' then delete from sessions where token_hash=encode(digest(p_token,'sha256'),'hex'); return jsonb_build_object('success',true); end if;
 if p_action='password' then
  if a->>'id' like 'admin:%' then raise exception 'Используй настройки пароля администратора'; end if;
  if length(coalesce(p_data->>'password','')) not between 16 and 72 then raise exception 'Пароль: от 16 до 72 символов'; end if;
  if p_data->>'password'<>trim(p_data->>'password') or exists(select 1 from staff where id<>(a->>'id')::uuid and password_hash=crypt(p_data->>'password',password_hash)) then raise exception 'Используй уникальный личный пароль без пробелов по краям'; end if;
  if not exists(select 1 from staff where id=(a->>'id')::uuid and password_hash=crypt(p_data->>'old_password',password_hash)) then raise exception 'Неверный текущий пароль'; end if;
  update staff set password_hash=crypt(p_data->>'password',gen_salt('bf',10)),updated_at=now() where id=(a->>'id')::uuid;
  delete from sessions where staff_id=(a->>'id')::uuid and token_hash<>encode(digest(p_token,'sha256'),'hex');
  return jsonb_build_object('success',true);
 end if;
 if p_action='config' then
  select jsonb_build_object('territories',coalesce((select jsonb_agg(to_jsonb(x) order by id) from territories x),'[]'),
   'points',coalesce((select jsonb_agg(to_jsonb(x) order by updated_at desc) from points x where role_name='admin' or (role_name='editor' and in_scope(a,x.territory_id))),'[]'),
   'recipients',case when role_name='admin' then coalesce((select jsonb_agg(to_jsonb(x) order by name) from recipients x),'[]') else coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name)) from recipients where active),'[]') end,
   'rules',case when role_name='admin' then coalesce((select jsonb_agg(to_jsonb(x)) from rules x),'[]') else '[]'::jsonb end,
   'staff',case when role_name='admin' then coalesce((select jsonb_agg(to_jsonb(x)-'password_hash') from staff x),'[]') else '[]'::jsonb end,
   'actor',a) into result;
  return result||jsonb_build_object('success',true);
 end if;
 if p_action='simulate' then
  if role_name<>'admin' then raise exception 'Только администратор'; end if;
  return jsonb_build_object('success',true,'route',route(p_data->>'country',p_data->>'city',p_data->>'type'));
 end if;
 if p_action in ('requests','request','demand') then
  if role_name not in ('admin','manager','supervisor') then raise exception 'Нет доступа к заявкам'; end if;
  if p_action='request' then
   select * into r from requests where id=(p_data->>'id')::uuid;
   if r.id is null or not can_read(a,r) then raise exception using errcode='42501',message='Заявка недоступна'; end if;
   return jsonb_build_object('success',true,'request',to_jsonb(r)-'idempotency_key'-'payload_hash',
    'events',coalesce((select jsonb_agg(to_jsonb(e) order by created_at) from events e where request_id=r.id),'[]'),
    'notifications',coalesce((select jsonb_agg(to_jsonb(o)-'lease_token') from outbox o where request_id=r.id),'[]'));
  end if;
  if p_action='demand' and role_name not in ('admin','supervisor') then raise exception 'Нет доступа к сводке'; end if;
  with filtered as (select * from requests x where can_read(a,x)
   and (coalesce(p_data->>'country','')='' or country=p_data->>'country')
   and (coalesce(p_data->>'city','')='' or norm(city) like '%'||norm(p_data->>'city')||'%' or norm(snapshot->'city_names'->>'ru') like '%'||norm(p_data->>'city')||'%')
   and (coalesce(p_data->>'type','')='' or type=p_data->>'type')
   and (coalesce(p_data->>'sku','')='' or sku ilike '%'||(p_data->>'sku')||'%')
   and (coalesce(p_data->>'status','')='' or status=p_data->>'status')
   and (coalesce(p_data->>'recipient_id','')='' or assigned_recipient::text=p_data->>'recipient_id')
   and (coalesce(p_data->>'from','')='' or created_at>=(p_data->>'from')::date)
   and (coalesce(p_data->>'to','')='' or created_at<(p_data->>'to')::date+interval '1 day')
   and (coalesce(p_data->>'no_store','')<>'true' or snapshot->>'has_store'='false')),
  grouped as (select country,coalesce(snapshot->'city_names'->>'ru',city) city,sku,type,(snapshot->>'has_store'='false') no_store,count(*) count from filtered group by country,coalesce(snapshot->'city_names'->>'ru',city),sku,type,(snapshot->>'has_store'='false'))
  select case when p_action='demand' then jsonb_build_object('success',true,'rows',coalesce((select jsonb_agg(to_jsonb(g) order by count desc) from grouped g),'[]'))
  else jsonb_build_object('success',true,'total',(select count(*) from filtered),'requests',coalesce((select jsonb_agg(to_jsonb(f)-'contact'-'comment'-'idempotency_key'-'payload_hash') from (select * from filtered order by created_at desc limit 100 offset greatest(0,coalesce((p_data->>'offset')::integer,0))) f),'[]')) end into result;
  return result;
 end if;
 if p_action in ('update_request','retry_notification') then
  select * into r from requests where id=(p_data->>'id')::uuid for update;
  if r.id is null or not can_read(a,r) then raise exception using errcode='42501',message='Заявка недоступна'; end if;
  if p_action='retry_notification' then
   if role_name<>'admin' then raise exception 'Только администратор'; end if;
   update outbox set state='pending',attempts=0,next_attempt=now(),lease_until=null,error=null where request_id=r.id and state='failed';
   insert into events(request_id,kind,actor) values(r.id,'notification_retry',a->>'name');
   return jsonb_build_object('success',true);
  end if;
  if coalesce((p_data->>'revision')::integer,0)<>r.revision then raise exception 'Заявка изменена другим сотрудником. Обнови карточку.'; end if;
  old:=to_jsonb(r)-'contact'-'comment'-'idempotency_key'-'payload_hash';
  if p_data ? 'recipient_id' and p_data->>'recipient_id'<>r.assigned_recipient::text then
   if role_name not in ('admin','supervisor') then raise exception 'Нет права менять ответственного'; end if;
   select * into q from recipients where id=(p_data->>'recipient_id')::uuid and active and not absent;
   if q.id is null then raise exception 'Получатель недоступен'; end if;
   if role_name='supervisor' and not exists(select 1 from staff s where s.recipient_id=q.id and s.active and s.territories && array(select jsonb_array_elements_text(a->'territories'))) then
    -- A supervisor can assign only to a team member in an intersecting territory.
    raise exception 'Получатель вне твоей территории';
   end if;
   r.assigned_recipient:=q.id;
   insert into outbox(request_id,recipient_id) values(r.id,q.id);
  end if;
  if p_data ? 'status' then
   if p_data->>'status' not in ('new','in_progress','closed') then raise exception 'Некорректный статус'; end if;
   if r.status='new' and p_data->>'status'='closed' then raise exception 'Сначала возьми заявку в работу'; end if;
   r.status:=p_data->>'status'; r.outcome:=case when r.status='closed' then p_data->>'outcome' else null end;
   if r.status='closed' and (r.outcome is null or r.outcome not in ('purchase','partner','delivery_unavailable','other')) then raise exception 'Выбери итог обращения'; end if;
  end if;
  if length(coalesce(p_data->>'note',''))>3000 then raise exception 'Комментарий слишком длинный'; end if;
  update requests set assigned_recipient=r.assigned_recipient,status=r.status,outcome=r.outcome,revision=revision+1,updated_at=now() where id=r.id;
  insert into events(request_id,kind,actor,data) values(r.id,'updated',a->>'name',jsonb_build_object('before',old,'status',r.status,'outcome',r.outcome,'recipient_id',r.assigned_recipient,'note',p_data->>'note'));
  return jsonb_build_object('success',true);
 end if;
 if p_action='audit' then
  if role_name<>'admin' then raise exception 'Только администратор'; end if;
  return jsonb_build_object('success',true,'audit',coalesce((select jsonb_agg(to_jsonb(x)) from (select * from audit order by id desc limit 200) x),'[]'));
 end if;
 if p_action like 'save_%' then
  perform pg_advisory_xact_lock(87112701);
  v:=p_data; sid:=v->>'id';
  if p_action<>'save_point' and role_name<>'admin' then raise exception 'Только администратор'; end if;
  if p_action='save_territory' then
   if sid is null or sid!~'^[A-Za-z0-9_-]{2,80}$' then raise exception 'Укажи код территории (2–80 букв, цифр, _ или -)'; end if;
   select to_jsonb(x) into old from territories x where id=sid for update;
   if old is not null and (v->>'revision')::integer is distinct from (old->>'revision')::integer then raise exception 'Территория изменена. Обнови данные.'; end if;
   if v->>'kind'='country' then
    if v->>'parent_id' is not null or v->>'country'<>sid then raise exception 'Страна должна иметь собственный код без родителя'; end if;
   elsif v->>'kind'='region' then
    if not exists(select 1 from territories where id=v->>'parent_id' and kind='country' and id=v->>'country') then raise exception 'У области должна быть страна'; end if;
   elsif v->>'kind'='city' then
    if not exists(select 1 from territories where id=v->>'parent_id' and kind in ('country','region') and country=v->>'country') then raise exception 'У города должна быть страна или область этой страны'; end if;
   else raise exception 'Некорректный тип территории'; end if;
   if old is not null and (old->>'kind'<>v->>'kind' or old->>'country'<>v->>'country') then raise exception 'Тип и страна существующей территории неизменны'; end if;
   if not valid_names(v->'names',true) then raise exception 'Нужны текстовые названия на RU / KZ / EN (до 250 символов)'; end if;
   if jsonb_typeof(v->'aliases') is distinct from 'array' or jsonb_array_length(v->'aliases')>200 then raise exception 'Варианты поиска: список до 200 названий'; end if;
   if exists(select 1 from jsonb_array_elements(v->'aliases') x where jsonb_typeof(x)<>'string' or length(x#>>'{}')>160) then raise exception 'Проверь варианты поиска'; end if;
   if old is not null and old->>'kind'='country' and (v->>'active')::boolean=false then raise exception 'Страну с историей нельзя отключить; меняй точки и правила'; end if;
   if exists(select 1 from territories where id=v->>'parent_id' and not active) then raise exception 'Родительская территория отключена'; end if;
   insert into territories(id,kind,parent_id,country,names,aliases,active)
   values(sid,v->>'kind',v->>'parent_id',v->>'country',v->'names',array(select jsonb_array_elements_text(coalesce(v->'aliases','[]'))),coalesce((v->>'active')::boolean,true))
   on conflict(id) do update set parent_id=excluded.parent_id,names=excluded.names,aliases=excluded.aliases,active=excluded.active,revision=territories.revision+1,updated_at=now();
   select to_jsonb(x) into result from territories x where id=sid;
  elsif p_action='save_point' then
   if role_name not in ('admin','editor') then raise exception 'Нет права менять точки'; end if;
   rid:=coalesce(nullif(sid,'')::uuid,gen_random_uuid()); sid:=rid::text;
   select * into pt from points where id=rid for update; old:=case when pt.id is not null then to_jsonb(pt) end;
   if not in_scope(a,v->>'territory_id') or (pt.id is not null and not in_scope(a,pt.territory_id)) then raise exception 'Точка вне твоей территории'; end if;
   if pt.id is not null and (v->>'revision')::integer is distinct from pt.revision then raise exception 'Точка изменена. Обнови данные.'; end if;
   if not exists(select 1 from territories where id=v->>'territory_id' and kind='city' and active) then raise exception 'Выбери действующий город'; end if;
   if role_name='editor' and (v->>'status'<>'draft' or (pt.id is not null and (pt.kind<>v->>'kind' or pt.territory_id<>v->>'territory_id'))) then raise exception 'Редактор сохраняет черновик; публикация и перенос доступны администратору'; end if;
   item:=v->'data';
   if jsonb_typeof(item) is distinct from 'object' or length(trim(coalesce(item->>'name','')))=0 then raise exception 'Укажи название точки'; end if;
   if exists(select 1 from jsonb_each(item) x where x.key in ('name','address','hours','phone','email','website','note') and (jsonb_typeof(x.value)<>'string' or length(x.value#>>'{}')>2000)) then raise exception 'Публичные поля должны быть текстом до 2000 символов'; end if;
   if item ? 'names' and not valid_names(item->'names') then raise exception 'Проверь переводы названия точки'; end if;
   if item ? 'pickup' and jsonb_typeof(item->'pickup')<>'boolean' then raise exception 'Некорректный флаг самовывоза'; end if;
   if exists(select 1 from jsonb_each(item) x where x.key in ('lat','lng') and jsonb_typeof(x.value)<>'number') then raise exception 'Координаты должны быть числами'; end if;
   if exists(select 1 from jsonb_object_keys(item) k where k not in ('name','names','address','hours','phone','email','website','lat','lng','pickup','functions','note')) then raise exception 'В публичных данных есть неизвестное поле'; end if;
   if coalesce(item->>'website','')<>'' and item->>'website'!~'^https://' then raise exception 'Сайт должен начинаться с https://'; end if;
   if coalesce(item->>'email','')<>'' and item->>'email'!~'^[^[:space:]@,;]+@[^[:space:]@,;]+\.[^[:space:]@,;]+$' then raise exception 'Проверь публичный email'; end if;
   if coalesce(item->>'phone','')<>'' and item->>'phone'!~'^[+0-9 ()-]{7,40}$' then raise exception 'Проверь публичный телефон'; end if;
   if (item->>'lat' is null)<>(item->>'lng' is null) or abs((item->>'lat')::numeric)>90 or abs((item->>'lng')::numeric)>180 then raise exception 'Проверь координаты'; end if;
   if jsonb_typeof(item->'functions') is distinct from 'array' then raise exception 'Укажи фактические функции'; end if;
   if exists(select 1 from jsonb_array_elements_text(item->'functions') f where f not in ('retail','representative','wholesale','storage','manufacturing','factory_supply')) then raise exception 'Некорректная функция точки'; end if;
   if v->>'kind'<>'store' and item->'functions' ? 'retail' then raise exception 'Розничные продажи разрешены только для подтверждённого магазина'; end if;
   if v->>'status'='published' and v->>'kind'='store' and (
    not (item->'functions' ? 'retail') or coalesce(trim(item->>'address'),'')='' or coalesce(trim(item->>'hours'),'')='' or coalesce(trim(item->>'phone'),'')='') then raise exception 'Для магазина нужны розничная функция, адрес, часы и публичный телефон'; end if;
   insert into points(id,territory_id,kind,status,data,published_data) values(rid,v->>'territory_id',v->>'kind',v->>'status',item,case when v->>'status'='published' then item end)
   on conflict(id) do update set territory_id=excluded.territory_id,kind=excluded.kind,
    status=case when role_name='editor' then points.status else excluded.status end,data=item,
    published_data=case when excluded.status='published' then item else points.published_data end,revision=points.revision+1,updated_at=now();
   select to_jsonb(x) into result from points x where id=rid;
  elsif p_action='save_recipient' then
   rid:=coalesce(nullif(sid,'')::uuid,gen_random_uuid()); sid:=rid::text;
   select to_jsonb(x) into old from recipients x where id=rid for update;
   if old is not null and (v->>'revision')::integer is distinct from (old->>'revision')::integer then raise exception 'Получатель изменён. Обнови данные.'; end if;
   if length(trim(coalesce(v->>'name','')))=0 then raise exception 'Укажи название получателя'; end if;
   if not valid_names(coalesce(v->'public_label','{}')) then raise exception 'Проверь публичные названия получателя'; end if;
   if v->>'channel'='email' and coalesce(v->>'notification_address','')!~'^[^[:space:]@,;]+@[^[:space:]@,;]+\.[^[:space:]@,;]+$' then raise exception 'Проверь внутренний email'; end if;
   if v->>'channel'='webhook' and coalesce(v->>'notification_address','')!~'^https://' then raise exception 'Webhook должен использовать https://'; end if;
   if nullif(v->>'substitute_id','')::uuid=rid then raise exception 'Нельзя назначить себя заменой'; end if;
   insert into recipients(id,name,public_label,active,absent,substitute_id,channel,notification_address)
   values(rid,v->>'name',coalesce(v->'public_label','{}'),coalesce((v->>'active')::boolean,true),coalesce((v->>'absent')::boolean,false),nullif(v->>'substitute_id','')::uuid,coalesce(v->>'channel','cms'),coalesce(v->>'notification_address',''))
   on conflict(id) do update set name=excluded.name,public_label=excluded.public_label,active=excluded.active,absent=excluded.absent,substitute_id=excluded.substitute_id,channel=excluded.channel,
    notification_address=excluded.notification_address,revision=recipients.revision+1,updated_at=now();
   perform validate_config(); select to_jsonb(x) into result from recipients x where id=rid;
  elsif p_action='save_rule' then
   rid:=coalesce(nullif(sid,'')::uuid,gen_random_uuid()); sid:=rid::text;
   select to_jsonb(x) into old from rules x where id=rid for update;
   if old is not null and (v->>'revision')::integer is distinct from (old->>'revision')::integer then raise exception 'Правило изменено. Обнови данные.'; end if;
   insert into rules(id,type,territory_id,recipient_id,active) values(rid,v->>'type',nullif(v->>'territory_id',''),(v->>'recipient_id')::uuid,coalesce((v->>'active')::boolean,true))
   on conflict(id) do update set type=excluded.type,territory_id=excluded.territory_id,recipient_id=excluded.recipient_id,active=excluded.active,revision=rules.revision+1,updated_at=now();
   perform validate_config(); select to_jsonb(x) into result from rules x where id=rid;
  elsif p_action='save_staff' then
   rid:=coalesce(nullif(sid,'')::uuid,gen_random_uuid()); sid:=rid::text;
   select to_jsonb(x)-'password_hash' into old from staff x where id=rid for update;
   if old is not null and (v->>'revision')::integer is distinct from (old->>'revision')::integer then raise exception 'Сотрудник изменён. Обнови данные.'; end if;
   if length(trim(coalesce(v->>'name','')))=0 then raise exception 'Укажи имя сотрудника'; end if;
   if old is null and length(coalesce(v->>'password',''))<16 then raise exception 'Задай пароль от 16 символов'; end if;
   if coalesce(v->>'password','')<>'' and length(v->>'password') not between 16 and 72 then raise exception 'Пароль: 16–72 символа'; end if;
   if coalesce(v->>'password','')<>'' and (v->>'password'<>trim(v->>'password') or exists(select 1 from staff where id<>rid and password_hash=crypt(v->>'password',password_hash))) then raise exception 'Используй уникальный личный пароль без пробелов по краям'; end if;
   ids:=array(select jsonb_array_elements_text(coalesce(v->'territories','[]')));
   if exists(select 1 from unnest(ids) i where not exists(select 1 from territories where id=i)) then raise exception 'Неизвестная территория'; end if;
   if v->>'role' in ('editor','supervisor') and cardinality(ids)=0 then raise exception 'Выбери территории сотрудника'; end if;
   if v->>'role'='manager' and nullif(v->>'recipient_id','') is null then raise exception 'Менеджеру нужна очередь получателя'; end if;
   insert into staff(id,name,role,territories,recipient_id,password_hash,active)
   values(rid,v->>'name',v->>'role',ids,nullif(v->>'recipient_id','')::uuid,case when coalesce(v->>'password','')<>'' then crypt(v->>'password',gen_salt('bf',10)) end,coalesce((v->>'active')::boolean,true))
   on conflict(id) do update set name=excluded.name,role=excluded.role,territories=excluded.territories,recipient_id=excluded.recipient_id,
    password_hash=coalesce(excluded.password_hash,staff.password_hash),active=excluded.active,revision=staff.revision+1,updated_at=now();
   if old is not null then delete from sessions where staff_id=rid; end if;
   select to_jsonb(x)-'password_hash' into result from staff x where id=rid;
  else raise exception 'Неизвестное действие'; end if;
  insert into audit(entity,entity_id,actor,before_data,after_data) values(p_action,sid,a->>'name',old,result);
  return jsonb_build_object('success',true,'item',result);
 end if;
 raise exception 'Неизвестное действие';
end $$;

revoke all on all functions in schema laute_buy_private from public,anon,authenticated;
revoke all on function public.laute_buy(text,text,jsonb),public.laute_buy_login(text) from public;
grant execute on function public.laute_buy(text,text,jsonb),public.laute_buy_login(text) to anon,authenticated;

-- Start with geographic facts and existing business queues. No unconfirmed retail locations.
insert into laute_buy_private.territories(id,kind,parent_id,country,names,aliases) values
 ('RU','country',null,'RU','{"ru":"Россия","kz":"Ресей","en":"Russia"}','{}'),
 ('KZ','country',null,'KZ','{"ru":"Казахстан","kz":"Қазақстан","en":"Kazakhstan"}','{}'),
 ('CN','country',null,'CN','{"ru":"Китай","kz":"Қытай","en":"China"}','{}'),
 ('US','country',null,'US','{"ru":"США","kz":"АҚШ","en":"United States"}','{}'),
 ('AE','country',null,'AE','{"ru":"ОАЭ","kz":"БАӘ","en":"United Arab Emirates"}','{}'),
 ('OTHER','country',null,'OTHER','{"ru":"Другая страна","kz":"Басқа ел","en":"Other country"}','{}'),
 ('RU-NSO','region','RU','RU','{"ru":"Новосибирская область","kz":"Новосібір облысы","en":"Novosibirsk region"}','{}'),
 ('RU-TOM','region','RU','RU','{"ru":"Томская область","kz":"Томск облысы","en":"Tomsk region"}','{}'),
 ('KZ-ALM','region','KZ','KZ','{"ru":"Алматинская область","kz":"Алматы облысы","en":"Almaty region"}','{}'),
 ('KZ-VKO','region','KZ','KZ','{"ru":"Восточно-Казахстанская область","kz":"Шығыс Қазақстан облысы","en":"East Kazakhstan region"}','{}'),
 ('novosibirsk','city','RU-NSO','RU','{"ru":"Новосибирск","kz":"Новосібір","en":"Novosibirsk"}','{НСК,Novosibirsk}'),
 ('tomsk','city','RU-TOM','RU','{"ru":"Томск","kz":"Томск","en":"Tomsk"}','{}'),
 ('moscow','city','RU','RU','{"ru":"Москва","kz":"Мәскеу","en":"Moscow"}','{}'),
 ('almaty','city','KZ-ALM','KZ','{"ru":"Алматы","kz":"Алматы","en":"Almaty"}','{Алма-Ата,Alma-Ata}'),
 ('oskemen','city','KZ-VKO','KZ','{"ru":"Усть-Каменогорск","kz":"Өскемен","en":"Oskemen"}','{Усть-Каменогорск,Өскемен,Ust-Kamenogorsk,Oskemen}'),
 ('wenzhou','city','CN','CN','{"ru":"Вэньчжоу","kz":"Вэньчжоу","en":"Wenzhou"}','{Wenzhou}'),
 ('miami','city','US','US','{"ru":"Майами","kz":"Майами","en":"Miami"}','{}');
insert into laute_buy_private.recipients(id,name,public_label,channel,notification_address) values
 ('00000000-0000-4000-8000-000000000001','Международная очередь LAUTE','{"ru":"Международный отдел LAUTE","kz":"LAUTE халықаралық бөлімі","en":"LAUTE international team"}','cms',''),
 ('00000000-0000-4000-8000-000000000002','Россия — резерв страны','{"ru":"Команда LAUTE в России","kz":"Ресейдегі LAUTE тобы","en":"LAUTE Russia team"}','cms',''),
 ('00000000-0000-4000-8000-000000000003','Казахстан — резерв страны (местный контакт ТОО требует подтверждения)','{"ru":"Команда направления Казахстан","kz":"Қазақстан бағытының тобы","en":"Kazakhstan team"}','cms','');
insert into laute_buy_private.recipients(name,active) values
 ('Сергей — Новосибирск и область (контакт не подтверждён)',false),
 ('Евгений — Томск и область (контакт не подтверждён)',false),
 ('Алматы и область — требуется ответственный',false),
 ('Усть-Каменогорск и область — требуется ответственный',false);
insert into laute_buy_private.rules(type,territory_id,recipient_id)
 select typ,t.territory,t.recipient::uuid from unnest(array['retail','wholesale','partnership']) typ cross join
 (values(null::text,'00000000-0000-4000-8000-000000000001'),('RU','00000000-0000-4000-8000-000000000002'),('KZ','00000000-0000-4000-8000-000000000003')) t(territory,recipient);
insert into laute_buy_private.rules(type,territory_id,recipient_id,active)
 select typ,t.territory,q.id,false from unnest(array['retail','wholesale','partnership']) typ cross join
 (values('novosibirsk','Сергей%'),('RU-NSO','Сергей%'),('tomsk','Евгений%'),('RU-TOM','Евгений%'),('almaty','Алматы%'),('KZ-ALM','Алматы%'),('oskemen','Усть-Каменогорск%'),('KZ-VKO','Усть-Каменогорск%')) t(territory,pattern)
 join laute_buy_private.recipients q on q.name like t.pattern;
insert into laute_buy_private.points(territory_id,kind,status,data,published_data) values
 ('novosibirsk','office','published','{"name":"LAUTE — Новосибирск","names":{"ru":"LAUTE — Новосибирск","kz":"LAUTE — Новосібір","en":"LAUTE Novosibirsk"},"address":"Россия, Новосибирск, ул. Блюхера, 71","hours":"Пн–Пт 09:00–18:00 (Новосибирск)","phone":"+7 (983) 310-56-26","email":"nsk@laute.ltd","pickup":false,"functions":["representative","wholesale"]}',null),
 ('almaty','warehouse','draft','{"name":"Алматы — склад (условия посещения требуют подтверждения)","address":"пр. Райымбека, 212","pickup":false,"functions":["storage"]}',null),
 ('wenzhou','factory','published','{"name":"Производство LAUTE — Вэньчжоу","names":{"ru":"Производство LAUTE — Вэньчжоу","kz":"LAUTE өндірісі — Вэньчжоу","en":"LAUTE manufacturing — Wenzhou"},"email":"opt@laute.ltd","pickup":false,"functions":["manufacturing","factory_supply"]}',null),
 ('miami','office','draft','{"name":"Майами — роль и деловой контакт требуют подтверждения","pickup":false,"functions":[]}',null);
update laute_buy_private.points set published_data=data where status='published';

-- Durable outbox worker. Claim and completion are separate transactions; a lost worker
-- lease can be reclaimed. Provider idempotency uses the stable outbox UUID.
create table laute_buy_private.worker_config (id boolean primary key default true check(id), secret text not null);
alter table laute_buy_private.worker_config enable row level security;
insert into laute_buy_private.worker_config values(true,encode(extensions.gen_random_bytes(32),'hex'));
create function public.laute_buy_notifications(p_action text,p_key text,p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=laute_buy_private,public,pg_temp as $$
declare o outbox; q recipients; r requests; lease uuid;
begin
 if not exists(select 1 from worker_config where secret=p_key) then raise exception using errcode='28000',message='Invalid worker'; end if;
 if p_action='claim' then
  -- Resolve CMS-only notifications locally without claiming an external delivery.
  update outbox x set state='cms',error=null from recipients y where x.recipient_id=y.id and y.channel='cms' and x.state='pending';
  update outbox set state='failed',error='Worker lease expired after final attempt',lease_until=null where state='sending' and lease_until<now() and attempts>=5;
  select * into o from outbox where attempts<5 and ((state='pending' and next_attempt<=now()) or (state='sending' and lease_until<now())) order by created_at for update skip locked limit 1;
  if o.id is null then return jsonb_build_object('success',true,'job',null); end if;
  select * into q from recipients where id=o.recipient_id;
  select * into r from requests where id=o.request_id;
  lease:=gen_random_uuid();
  update outbox set state='sending',attempts=attempts+1,lease_until=now()+interval '2 minutes',lease_token=lease where id=o.id;
  return jsonb_build_object('success',true,'job',jsonb_build_object('id',o.id,'lease',lease,'channel',q.channel,'address',q.notification_address,
   'number',r.number,'country',r.country,'city',r.city,'type',r.type,'sku',r.sku,'url','https://markpronenko7-cloud.github.io/laute/admin?buy_request='||r.id::text));
 elsif p_action='complete' then
  select * into o from outbox where id=(p_data->>'id')::uuid and state='sending' and lease_token=(p_data->>'lease')::uuid for update;
  if o.id is null then return jsonb_build_object('success',true,'stale',true); end if;
  update outbox set state=case when p_data->>'delivered'='true' then 'delivered' when attempts>=5 then 'failed' else 'pending' end,
   error=case when p_data->>'delivered'='true' then null else left(coalesce(p_data->>'error','Delivery failed'),500) end,
   next_attempt=now()+make_interval(secs=>least(3600,30*power(2,attempts)::integer)),lease_until=null,lease_token=null where id=o.id;
  insert into events(request_id,kind,actor,data) values(o.request_id,'notification','worker',jsonb_build_object('outbox_id',o.id,'attempt',o.attempts,'delivered',p_data->>'delivered'='true'));
  return jsonb_build_object('success',true);
 end if;
 raise exception 'Unknown worker action';
end $$;
revoke all on function public.laute_buy_notifications(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.laute_buy_notifications(text,text,jsonb) to service_role;
