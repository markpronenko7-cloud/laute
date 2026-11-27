-- Production-safe verification: all fixtures and writes roll back before Cron can see them.
begin;
do $$
declare token text; data jsonb; first_result jsonb; second_result jsonb; key_id uuid; v_request_id uuid;
 cfg jsonb; sergey jsonb; evgeny jsonb; rule_row jsonb; staff_row jsonb; staff_login jsonb; denied boolean;
begin
 token:='qa-buy-rollback-'||gen_random_uuid()::text;
 insert into public.laute_admin_sessions(token,expires_at) values(token,now()+interval '10 minutes');
 cfg:=public.laute_buy('config',token);
 if cfg->'actor'->>'role'<>'admin' then raise exception 'Master session compatibility failed'; end if;
 select x into sergey from jsonb_array_elements(cfg->'recipients') x where x->>'name' like 'Сергей%';
 select x into evgeny from jsonb_array_elements(cfg->'recipients') x where x->>'name' like 'Евгений%';
 perform public.laute_buy('save_recipient',token,sergey||'{"active":true}'::jsonb);
 perform public.laute_buy('save_recipient',token,evgeny||'{"active":true}'::jsonb);
 for rule_row in select x from jsonb_array_elements(cfg->'rules') x where x->>'type'='wholesale' and x->>'territory_id' in ('tomsk','novosibirsk') loop
  perform public.laute_buy('save_rule',token,rule_row||'{"active":true}'::jsonb);
 end loop;
 if public.laute_buy('simulate',token,'{"country":"RU","city":"Tomsk","type":"wholesale"}')->'route'->>'recipient_id'<>evgeny->>'id' then raise exception 'Tomsk route failed'; end if;
 if public.laute_buy('simulate',token,'{"country":"RU","city":"Новосибирск","type":"wholesale"}')->'route'->>'recipient_id'<>sergey->>'id' then raise exception 'Novosibirsk route failed'; end if;
 key_id:=gen_random_uuid();
 data:=jsonb_build_object('country','KZ','city','QA несуществующий город','type','retail','sku','TRUMP101GQ','language','en','source','qa_rollback','channel','email','contact','qa-rollback@example.invalid','consent',true,'idempotency_key',key_id);
 first_result:=public.laute_buy('submit',null,data);second_result:=public.laute_buy('submit',null,data);
 if first_result->>'number'<>second_result->>'number' then raise exception 'Duplicate number'; end if;
 select id into v_request_id from laute_buy_private.requests where idempotency_key=key_id;
 if (select count(*) from laute_buy_private.outbox where request_id=v_request_id)<>1 then raise exception 'Duplicate outbox'; end if;
 if (select assigned_recipient::text from laute_buy_private.requests where id=v_request_id)<>'00000000-0000-4000-8000-000000000003' then raise exception 'Kazakhstan fallback failed'; end if;
 if (select snapshot->>'has_store' from laute_buy_private.requests where id=v_request_id)<>'false' then raise exception 'Store snapshot failed'; end if;
 staff_row:=public.laute_buy('save_staff',token,jsonb_build_object('name','QA rollback manager','role','manager','territories','[]'::jsonb,'recipient_id',sergey->>'id','active',true,'password','QA-rollback-password-12345678'));
 staff_login:=public.laute_buy_login('QA-rollback-password-12345678');
 if staff_login->>'success'<>'true' then raise exception 'Staff login failed'; end if;
 denied:=false;
 begin perform public.laute_buy('request',staff_login->>'token',jsonb_build_object('id',v_request_id)); exception when insufficient_privilege then denied:=true; end;
 if not denied then raise exception 'Foreign request accessible'; end if;
 if has_schema_privilege('anon','laute_buy_private','usage') or has_function_privilege('anon','public.laute_buy_notifications(text,text,jsonb)','execute') then raise exception 'Public data permissions too broad'; end if;
 if jsonb_array_length(public.laute_buy('contacts',null)->'points')<>(select count(*) from laute_buy_private.points where status='published') then raise exception 'Public publication filter failed'; end if;
end $$;
rollback;
select 'PASS: master session, live routes, free city + SKU, atomic dedupe/outbox, scoped password login, direct-ID denial and private permissions; all fixtures rolled back' as verification;
