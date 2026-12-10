
begin;
create schema laute_service_private;
revoke all on schema laute_service_private from public, anon, authenticated;

create table public.laute_catalog_brands (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  mixer_legacy boolean not null default false,
  mixer_published boolean not null default false
);
alter table public.laute_catalog_brands enable row level security;
revoke all on public.laute_catalog_brands from public, anon, authenticated;
create table laute_service_private.brand_aliases (
  normalized text primary key,
  brand_id uuid not null references public.laute_catalog_brands
);

create function laute_service_private.normalize_brand(value text) returns text
language sql immutable set search_path = '' as $$
  select lower(trim(regexp_replace(value, '[[:space:] ]+', ' ', 'g')))
$$;

create function laute_service_private.catalog_brand() returns trigger
language plpgsql security definer set search_path = laute_service_private, pg_temp as $$
declare normalized_name text; canonical_name text; chosen uuid; published_mixer boolean;
begin
  normalized_name := normalize_brand(coalesce(nullif(normalize_brand(new.brand), ''), 'LAUTE'));
  canonical_name := trim(regexp_replace(coalesce(new.brand, ''), '[[:space:] ]+', ' ', 'g'));
  perform pg_advisory_xact_lock(hashtextextended('laute-catalog-brand:' || normalized_name, 0));
  select a.brand_id, b.name into chosen, canonical_name
    from brand_aliases a join public.laute_catalog_brands b on b.id=a.brand_id
    where a.normalized=normalized_name;
  if chosen is null then
    canonical_name := case normalized_name when 'laute' then 'LAUTE'
      when 'oute' then 'Oute' when 'rainsberg' then 'Rainsberg'
      else trim(regexp_replace(new.brand, '[[:space:] ]+', ' ', 'g')) end;
    insert into public.laute_catalog_brands(name) values (canonical_name) returning id into chosen;
    insert into brand_aliases values (normalized_name,chosen);
  end if;
  new.brand := canonical_name;
  new.brand_id := chosen;
  published_mixer := upper(trim(coalesce(new.status,''))) in ('АКТИВЕН','ОПУБЛИКОВАН','PUBLISHED','ACTIVE')
    and coalesce(new.category,'') ~* 'смесител|faucet|mixer tap|араластырғыш'
    and coalesce(new.category,'') !~* 'кабин|enclosur|аксессуар|запчаст|parts|accessor';
  if published_mixer then
    update public.laute_catalog_brands set mixer_published=true where id=chosen and not mixer_published;
  end if;
  return new;
end $$;
revoke all on function laute_service_private.catalog_brand() from public,anon,authenticated;

alter table public.laute_products add column brand_id uuid references public.laute_catalog_brands;
create index laute_products_brand_id on public.laute_products(brand_id);
insert into public.laute_catalog_brands (name,mixer_legacy) values ('LAUTE',false),('Oute',true),('Rainsberg',true);
insert into laute_service_private.brand_aliases select lower(name), id from public.laute_catalog_brands;
create trigger laute_products_catalog_brand before insert or update of brand,category,status,brand_id on public.laute_products
for each row execute function laute_service_private.catalog_brand();
update public.laute_products set brand=brand;

create table laute_service_private.settings (
  singleton boolean primary key default true check(singleton),
  published jsonb not null default '{}',
  draft jsonb not null default '{}',
  revision integer not null default 0
);
insert into laute_service_private.settings default values;
create table laute_service_private.history (
  id bigint generated always as identity primary key,
  action text not null, actor text not null, changed_at timestamptz not null default now(),
  previous jsonb, current jsonb
);
create table laute_service_private.staff (
  id text primary key, name text not null, secret text not null, active boolean not null default true
);
create table laute_service_private.sessions (
  token_hash text primary key, staff_id text not null references laute_service_private.staff,
  expires_at timestamptz not null default now()+interval '12 hours'
);
create index laute_service_sessions_staff on laute_service_private.sessions(staff_id);
create table laute_service_private.worker_config (singleton boolean primary key check(singleton), proof text not null);
create table laute_service_private.limits (
  key text primary key, started timestamptz not null, attempts integer not null
);
create table laute_service_private.uploads (
  id uuid primary key, files jsonb not null, created_at timestamptz not null default now()
);
create table laute_service_private.requests (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity unique,
  key uuid not null unique, fingerprint text not null,
  country text not null, type text not null check(type in ('mixer','cabin')),
  brand_id uuid references public.laute_catalog_brands,
  status text not null default 'new' check(status in ('new','working','closed')),
  created_at timestamptz not null default now(),
  snapshot jsonb not null, files jsonb not null, resolution jsonb not null default '{}',
  updated_at timestamptz not null default now(), updated_by text
);
create index laute_service_requests_country on laute_service_private.requests(country,seq desc);
create index laute_service_requests_brand on laute_service_private.requests(brand_id,seq desc);
create table laute_service_private.outbox (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references laute_service_private.requests,
  address text not null, fallback boolean not null, tries integer not null default 0,
  state text not null default 'pending' check(state in ('pending','sending','accepted','delivered','failed','unconfirmed')),
  next_at timestamptz not null default now(), lease uuid, provider_id text, accepted_at timestamptz,
  generation uuid not null default gen_random_uuid(), created_at timestamptz not null default now()
);
create index laute_service_outbox_due on laute_service_private.outbox(next_at) where state in ('pending','sending','accepted');
create index laute_service_outbox_request on laute_service_private.outbox(request_id);
create unique index laute_service_outbox_active on laute_service_private.outbox(request_id)
  where state in ('pending','sending','accepted');
create table laute_service_private.attempts (
  id bigint generated always as identity primary key, job_id uuid not null references laute_service_private.outbox,
  address text not null, state text not null, detail text, tried_at timestamptz not null default now()
);
create index laute_service_attempts_job on laute_service_private.attempts(job_id);

create function laute_service_private.actor(token text) returns jsonb
language plpgsql stable security definer set search_path = laute_service_private, extensions, pg_temp as $$
declare result jsonb;
begin
  if token is null then return null; end if;
  if public.laute_check_session(token) then
    return jsonb_build_object('role','admin','id','admin:' || left(encode(digest(token,'sha256'),'hex'),12),'name','Администратор LAUTE');
  end if;
  select jsonb_build_object('role','service_staff','id',s.id,'name',s.name) into result
    from sessions x join staff s on s.id=x.staff_id
    where x.token_hash=encode(digest(token,'sha256'),'hex') and x.expires_at>now() and s.active;
  return result;
end $$;

create function laute_service_private.number(value bigint) returns text
language sql immutable set search_path = '' as $$
  select 'LS-' || lpad(value::text,greatest(7,length(value::text)),'0')
$$;

-- Only the Edge Function calls this RPC. Employee authorization and country scope
-- are re-evaluated in SQL for every read, download and write.
create function public.laute_service_rpc(p_action text, p_token text default null, p_data jsonb default '{}')
returns jsonb language plpgsql security definer
set search_path = laute_service_private, extensions, pg_temp as $$
declare
  a jsonb; cfg settings%rowtype; r requests%rowtype; j outbox%rowtype; s staff%rowtype;
  b public.laute_catalog_brands%rowtype; c jsonb; result jsonb; old jsonb; dies boolean;
  target text; action_state text; attempt_state text; n integer; scope text[]; request_uuid uuid;
begin
  if p_action='worker_auth' then
    return jsonb_build_object('allowed',exists(select from worker_config where proof=p_data->>'proof'));
  elsif p_action='rate' then
    insert into limits values(p_data->>'key',now(),1)
    on conflict(key) do update set
      started=case when limits.started < now()-interval '15 minutes' then now() else limits.started end,
      attempts=case when limits.started < now()-interval '15 minutes' then 1 else limits.attempts+1 end
    returning attempts into n;
    return jsonb_build_object('allowed',n <= (p_data->>'max')::integer);
  elsif p_action='internal_settings' then
    select * into cfg from settings;
    return jsonb_build_object('config',cfg.published,'revision',cfg.revision,'brands',coalesce(
      (select jsonb_agg(jsonb_build_object('id',id,'name',name) order by name)
        from public.laute_catalog_brands where mixer_published or mixer_legacy),'[]'));
  elsif p_action='login_challenge' then
    select * into s from staff where id=p_data->>'id' and active;
    return jsonb_build_object('secret',s.secret);
  elsif p_action='login_finish' then
    select * into s from staff where id=p_data->>'id' and active for share;
    if not found or s.secret is distinct from p_data->>'secret' then return '{"error":"credentials"}'; end if;
    insert into sessions(token_hash,staff_id) values(encode(digest(p_data->>'token','sha256'),'hex'),s.id);
    return jsonb_build_object('session',jsonb_build_object('id',s.id,'role','service_staff','title',s.name));
  elsif p_action in ('lookup','submit') then
    perform pg_advisory_xact_lock(hashtextextended('laute-service:' || (p_data->>'key'),0));
    select * into r from requests where key=(p_data->>'key')::uuid;
    if found then
      if r.fingerprint<>p_data->>'fingerprint' then return '{"error":"duplicate_conflict"}'; end if;
      return jsonb_build_object('number',number(r.seq),'duplicate',true,'confirmation',r.snapshot->'confirmation');
    end if;
    if p_action='lookup' then return '{}'; end if;
    select * into cfg from settings for share;
    if (cfg.published->>'accepting') is distinct from 'true' then return '{"error":"closed"}'; end if;
    if cfg.revision<>(p_data->>'revision')::integer then return '{"error":"stale"}'; end if;
    select value into c from jsonb_array_elements(cfg.published->'countries') where value->>'id'=p_data->>'country' and value->>'active'='true';
    if not found then return '{"error":"country"}'; end if;
    if not ((c->'channels') ? (p_data->>'channel')) then return '{"error":"channel"}'; end if;
    target:=coalesce(nullif(c->>'email',''),cfg.published->>'fallback');
    if coalesce(target,'')='' then return '{"error":"closed"}'; end if;
    if p_data->>'brand_id' is not null then
      select * into b from public.laute_catalog_brands where id=(p_data->>'brand_id')::uuid and (mixer_published or mixer_legacy) for share;
      if not found then return '{"error":"brand"}'; end if;
    end if;
    if p_data->>'upload' is not null then
      delete from uploads where id=(p_data->>'upload')::uuid returning files into old;
      if old is null then return '{"error":"files"}'; end if;
    end if;
    insert into requests(key,fingerprint,country,type,brand_id,snapshot,files)
    values((p_data->>'key')::uuid,p_data->>'fingerprint',c->>'id',p_data->>'type',b.id,
      (p_data->'snapshot') || jsonb_build_object('recipient',target,'fallback',cfg.published->>'fallback',
      'brand_name',coalesce(b.name,p_data->'snapshot'->>'brand_name'),
      'staff_id',c->>'staff_id','responsible',(select name from staff where id=c->>'staff_id')),
      coalesce(old,'[]')) returning * into r;
    insert into outbox(request_id,address,fallback) values(r.id,target,lower(target)=lower(cfg.published->>'fallback'));
    return jsonb_build_object('number',number(r.seq),'duplicate',false,'confirmation',r.snapshot->'confirmation');
  elsif p_action='stage_files' then
    insert into uploads(id,files) values((p_data->>'id')::uuid,p_data->'files');
    return '{}';
  elsif p_action='unstage_files' then
    delete from uploads where id=(p_data->>'id')::uuid;
    return '{}';
  elsif p_action='cleanup' then
    delete from sessions where expires_at<now();
    delete from limits where started<now()-interval '1 day';
    select coalesce(jsonb_agg(x),'[]') into result from
      (select id,files from uploads where created_at<now()-interval '1 hour' order by created_at limit 30) x;
    return jsonb_build_object('uploads',result);
  elsif p_action='claim' then
    select * into j from outbox where state in ('pending','sending','accepted') and next_at<=now()
      order by next_at limit 1 for update skip locked;
    if not found then return '{}'; end if;
    action_state:=case when j.state='accepted' then 'poll' else 'send' end;
    update outbox set lease=gen_random_uuid(),next_at=now()+interval '2 minutes',
      state=case when action_state='send' then 'sending' else state end where id=j.id returning * into j;
    select * into r from requests where id=j.request_id;
    return jsonb_build_object('job',to_jsonb(j) || jsonb_build_object('action',action_state,'number',number(r.seq),
      'type',r.type,'snapshot',r.snapshot,'files',r.files));
  elsif p_action='complete' then
    select * into j from outbox where id=(p_data->>'id')::uuid and lease=(p_data->>'lease')::uuid for update;
    if not found then return '{"error":"lease"}'; end if;
    action_state:=p_data->>'state';
    if action_state='accepted' and j.state='sending' then
      update outbox set state='accepted',provider_id=p_data->>'provider_id',accepted_at=now(),tries=tries+1,
        lease=null,next_at=now()+interval '1 minute' where id=j.id;
    elsif action_state='delivered' and j.state='accepted' then
      update outbox set state='delivered',lease=null where id=j.id;
    elsif action_state='waiting' and j.state='accepted' then
      if j.accepted_at>now()-interval '72 hours' then
        update outbox set next_at=now()+interval '10 minutes',lease=null where id=j.id;
        return '{}';
      end if;
      action_state:='unconfirmed';
      update outbox set state='unconfirmed',lease=null where id=j.id;
    elsif action_state='failed' and j.state in ('sending','accepted') then
      n:=j.tries+case when j.state='sending' then 1 else 0 end;
      if n<2 then
        update outbox set state='pending',tries=n,lease=null,next_at=now()+interval '1 minute',
          provider_id=null,accepted_at=null,generation=case when j.state='accepted' then gen_random_uuid() else generation end
          where id=j.id;
      else
        update outbox set state='failed',tries=n,lease=null where id=j.id;
        select snapshot->>'fallback' into target from requests where id=j.request_id;
        if not j.fallback and coalesce(target,'')<>'' and lower(target)<>lower(j.address) then
          insert into outbox(request_id,address,fallback) values(j.request_id,target,true);
        end if;
      end if;
    else return '{"error":"delivery_state"}';
    end if;
    insert into attempts(job_id,address,state,detail) values(j.id,j.address,action_state,left(p_data->>'detail',240));
    return '{}';
  end if;

  a:=actor(p_token);
  if a is null then return '{"error":"auth"}'; end if;
  select * into cfg from settings;
  case
    when p_action='session' then return jsonb_build_object('session',jsonb_build_object('id',a->>'id','role',a->>'role','title',a->>'name'));
    when p_action='logout' then
      delete from sessions where token_hash=encode(digest(p_token,'sha256'),'hex');
      return '{}';
    else null;
  end case;
  if a->>'role'<>'admin' and p_action not in ('list','detail','attachment','update_request','request_options') then
    return '{"error":"forbidden"}';
  end if;
  if a->>'role'<>'admin' then
    scope:=array(select value->>'id' from jsonb_array_elements(cfg.published->'countries') where value->>'staff_id'=a->>'id');
  end if;

  if p_action='config' then
    return jsonb_build_object('published',cfg.published,'draft',cfg.draft,'revision',cfg.revision,
      'staff',coalesce((select jsonb_agg(to_jsonb(x)-'secret' order by name) from staff x),'[]'));
  elsif p_action in ('save_draft','publish') then
    select * into cfg from settings for update;
    if cfg.revision<>(p_data->>'revision')::integer then return '{"error":"stale"}'; end if;
    if exists(select from jsonb_array_elements(p_data->'config'->'countries') country
      where nullif(country->>'staff_id','') is not null and not exists(select from staff where id=country->>'staff_id' and active))
      then return '{"error":"staff"}'; end if;
    if exists(select from jsonb_array_elements(cfg.published->'countries') country
      where not exists(select from jsonb_array_elements(p_data->'config'->'countries') proposed where proposed->>'id'=country->>'id'))
      then return '{"error":"keep_countries"}'; end if;
    old:=case when p_action='publish' then cfg.published else cfg.draft end;
    update settings set draft=p_data->'config', revision=revision+1,
      published=case when p_action='publish' then p_data->'config' else published end returning * into cfg;
    insert into history(action,actor,previous,current) values(p_action,a->>'id',old,p_data->'config');
    return jsonb_build_object('revision',cfg.revision);
  elsif p_action='history' then
    select coalesce(jsonb_agg(x),'[]') into result from (select * from history order by id desc limit 50) x;
    return jsonb_build_object('history',result);
  elsif p_action='save_staff' then
    select * into s from staff where id=p_data->>'id' for update;
    old:=to_jsonb(s)-'secret';
    if p_data->>'secret' is null and s.secret is null then return '{"error":"staff"}'; end if;
    insert into staff values(p_data->>'id',p_data->>'name',coalesce(p_data->>'secret',s.secret),(p_data->>'active')::boolean)
      on conflict(id) do update set name=excluded.name,active=excluded.active,secret=excluded.secret returning * into s;
    if not s.active or p_data->>'secret' is not null then delete from sessions where staff_id=s.id; end if;
    result:=to_jsonb(s)-'secret';
    insert into history(action,actor,previous,current) values(p_action,a->>'id',old,result);
    return jsonb_build_object('staff',result);
  elsif p_action='brands' then
    select coalesce(jsonb_agg(x order by name),'[]') into result from public.laute_catalog_brands x;
    return jsonb_build_object('brands',result);
  elsif p_action='save_brand' then
    target:=normalize_brand(p_data->>'name');
    lock table public.laute_products in share row exclusive mode;
    perform pg_advisory_xact_lock(hashtextextended('laute-catalog-brand:' || target,0));
    if p_data->>'id' is null then
      if exists(select from brand_aliases where normalized=target) then return '{"error":"brand_exists"}'; end if;
      insert into public.laute_catalog_brands(name,mixer_legacy) values(p_data->>'name',(p_data->>'mixer_legacy')::boolean) returning * into b;
    else
      select * into b from public.laute_catalog_brands where id=(p_data->>'id')::uuid for update;
      if not found then return '{"error":"brand"}'; end if;
      if exists(select from brand_aliases where normalized=target and brand_id<>b.id) then return '{"error":"brand_exists"}'; end if;
      old:=to_jsonb(b);
      update public.laute_catalog_brands set name=p_data->>'name',mixer_legacy=(p_data->>'mixer_legacy')::boolean where id=b.id returning * into b;
    end if;
    insert into brand_aliases values(target,b.id) on conflict do nothing;
    if old is not null and old->>'name' is distinct from b.name then
      update public.laute_products set brand=b.name where brand_id=b.id;
    end if;
    insert into history(action,actor,previous,current) values(p_action,a->>'id',old,to_jsonb(b));
    return jsonb_build_object('brand',to_jsonb(b));
  elsif p_action='request_options' then
    return jsonb_build_object('countries',coalesce((select jsonb_agg(jsonb_build_object('id',v->>'id','name',v->'name'))
      from jsonb_array_elements(cfg.published->'countries') v where scope is null or v->>'id'=any(scope)),'[]'),
      'brands',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name) order by name)
        from public.laute_catalog_brands where mixer_legacy or mixer_published),'[]'),
      'resolutions',cfg.published->'forms'->'mixer'->'resolutions');
  elsif p_action='list' then
    select coalesce(jsonb_agg(x order by seq desc),'[]') into result from (
      select r0.id,seq,number(seq) as number,country,type,status,created_at,
        snapshot->>'brand_name' brand, snapshot->>'responsible' responsible,
        (select state from outbox o where o.request_id=r0.id order by o.created_at desc,o.id desc limit 1) delivery
      from requests r0 where (scope is null or country=any(scope))
        and (nullif(p_data->>'country','') is null or country=p_data->>'country')
        and (nullif(p_data->>'type','') is null or type=p_data->>'type')
        and (nullif(p_data->>'status','') is null or status=p_data->>'status')
        and (nullif(p_data->>'brand','') is null or brand_id=nullif(p_data->>'brand','')::uuid)
        and (p_data->>'before' is null or seq<(p_data->>'before')::bigint)
      order by seq desc limit 50) x;
    return jsonb_build_object('requests',result);
  elsif p_action in ('detail','attachment','update_request','retry') then
    request_uuid:=(p_data->>'id')::uuid;
    select * into r from requests where id=request_uuid and (scope is null or country=any(scope)) for update;
    if not found then return '{"error":"not_found"}'; end if;
    if p_action='detail' then
      result:=(to_jsonb(r)-'key'-'fingerprint'-'snapshot'-'files') || jsonb_build_object('number',number(r.seq),
        'snapshot',case when a->>'role'='admin' then r.snapshot else r.snapshot-'fallback'-'recipient' end,
        'files',coalesce((select jsonb_agg(f-'path') from jsonb_array_elements(r.files) f),'[]'),
        'attempts',coalesce((select jsonb_agg(case when a->>'role'='admin' then to_jsonb(t) else to_jsonb(t)-'address'-'detail' end order by t.id)
           from attempts t join outbox o on o.id=t.job_id where o.request_id=r.id),'[]'),
        'jobs',coalesce((select jsonb_agg(to_jsonb(o)-'generation'-'lease'-'provider_id'-
            case when a->>'role'='admin' then '' else 'address' end order by o.created_at,o.id) from outbox o where o.request_id=r.id),'[]'));
      return jsonb_build_object('request',result);
    elsif p_action='attachment' then
      select value into result from jsonb_array_elements(r.files) where value->>'id'=p_data->>'file';
      if result is null then return '{"error":"not_found"}'; end if;
      return jsonb_build_object('file',result);
    elsif p_action='retry' then
      if exists(select from outbox where request_id=r.id and state in ('accepted','pending','sending')) then return '{"error":"busy"}'; end if;
      target:=r.snapshot->>'recipient';
      insert into outbox(request_id,address,fallback) values(r.id,target,lower(target)=lower(r.snapshot->>'fallback')) returning * into j;
      insert into attempts(job_id,address,state,detail) values(j.id,target,'manual',a->>'id');
      return '{}';
    end if;
    if r.updated_at::text is distinct from (p_data->>'updated_at')::timestamptz::text then return '{"error":"stale"}'; end if;
    action_state:=p_data->>'status';
    if coalesce(action_state,'') not in ('new','working','closed') then return '{"error":"status"}'; end if;
    if r.type='mixer' then
      select value into c from jsonb_array_elements(cfg.published->'forms'->'mixer'->'resolutions')
        where value->>'id'=p_data->>'decision' and value->>'active'='true';
      if p_data->>'decision'=r.resolution->>'decision' and c is null then c:=r.resolution->'selected'; end if;
      if (coalesce(p_data->>'decision','')<>'' or action_state='closed') and c is null then return '{"error":"decision"}'; end if;
    elsif action_state='closed' and nullif(trim(p_data->>'answer'),'') is null then return '{"error":"answer"}'; end if;
    update requests set status=action_state,resolution=jsonb_build_object('decision',c->>'id','selected',c,'answer',left(trim(p_data->>'answer'),4000)),
      updated_at=clock_timestamp(),updated_by=a->>'id' where id=r.id;
    return '{}';
  end if;
  return '{"error":"unknown_action"}';
end $$;

revoke all on all tables in schema laute_service_private from public,anon,authenticated;
revoke all on all functions in schema laute_service_private from public,anon,authenticated;
revoke all on function public.laute_service_rpc(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.laute_service_rpc(text,text,jsonb) to service_role;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('laute-service-private','laute-service-private',false,20971520,
  array['image/jpeg','image/png','image/webp','image/heic','video/mp4','video/quicktime','application/pdf']);
-- Existing generic storage policies must never allow public reads of this bucket.
create policy laute_service_private_objects on storage.objects as restrictive for all to public
using(bucket_id<>'laute-service-private') with check(bucket_id<>'laute-service-private');
commit;
