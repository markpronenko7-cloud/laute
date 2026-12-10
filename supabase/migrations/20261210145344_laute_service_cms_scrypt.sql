
begin;
-- Keep the existing password and session table. Upgrade the verifier only after
-- the operator signs in successfully. A legacy bcrypt verifier cannot be
-- converted to scrypt without the password.
create function public.laute_service_auth(p_action text, p_token text default null, p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare a public.laute_admin_auth%rowtype; new_secret text; t text; result jsonb;
begin
  if p_action='legacy_login' then
    perform set_config('request.headers',jsonb_build_object('x-real-ip',p_data->>'ip')::text,true);
    return public.laute_buy_login(p_data->>'password');
  end if;
  select * into a from public.laute_admin_auth where id='master' for update;
  if not found then return '{"error":"credentials"}'; end if;
  if p_action='challenge' then
    return jsonb_build_object('secret',case when a.password_hash like 'scrypt$%' then a.password_hash end,
      'locked',coalesce(a.locked_until>now(),false));
  end if;

  new_secret:=p_data->>'new_secret';
  if p_action in ('upgrade','change') then
    if public.laute_check_session(p_token) is distinct from true then return '{"error":"auth"}'; end if;
    if new_secret is null or new_secret !~ '^scrypt\$[a-f0-9]{32}:[a-f0-9]{128}$' then return '{"error":"invalid"}'; end if;
    if a.password_hash like 'scrypt$%' then
      if p_action='upgrade' or a.password_hash is distinct from p_data->>'verified' then return '{"error":"stale"}'; end if;
    elsif a.password_hash is distinct from crypt(p_data->>'legacy_password',a.password_hash) then
      return '{"error":"credentials"}';
    end if;
    update public.laute_admin_auth set password_hash=new_secret,failed_attempts=0,locked_until=null,updated_at=now() where id='master';
    if p_action='change' then
      update public.laute_admin_sessions set expires_at=now() where token<>p_token and expires_at>now();
      insert into public.laute_audit_log(id,action,action_title,summary,session_id)
        values(gen_random_uuid()::text,'PASSWORD_CHANGED','Смена пароля администратора','Мастер-пароль изменён',left(p_token,8));
    end if;
    return '{"success":true}';
  end if;

  if not (a.password_hash like 'scrypt$%') or a.password_hash is distinct from p_data->>'verified' then return '{"error":"stale"}'; end if;
  if a.locked_until>now() then return '{"error":"rate"}'; end if;
  if p_action='reject' then
    a.failed_attempts:=case when a.locked_until is not null then 1 else coalesce(a.failed_attempts,0)+1 end;
    update public.laute_admin_auth set failed_attempts=a.failed_attempts,locked_until=
      case when a.failed_attempts>=5 then now()+interval '15 minutes' end, updated_at=now() where id='master';
    return case when a.failed_attempts>=5 then '{"error":"rate"}'::jsonb else '{"error":"credentials"}'::jsonb end;
  end if;
  if p_action<>'accept' then return '{"error":"invalid"}'; end if;

  t:=encode(gen_random_bytes(32),'hex');
  update public.laute_admin_auth set failed_attempts=0,locked_until=null,updated_at=now() where id='master';
  insert into public.laute_admin_sessions(token,expires_at) values(t,now()+interval '7 days');
  insert into public.laute_audit_log(id,action,action_title,summary,session_id)
    values(gen_random_uuid()::text,'LOGIN_SUCCESS','Успешный вход в панель управления','Авторизована сессия '||left(t,8),left(t,8));
  return jsonb_build_object('success',true,'token',t,'session',jsonb_build_object('id','laute_sess_'||left(t,8),
    'role','admin','title','Администратор LAUTE','createdAt',now()));
end $$;
revoke all on function public.laute_service_auth(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.laute_service_auth(text,text,jsonb) to service_role;

-- Preserve the existing legacy RPC signatures for staff and pre-upgrade clients.
-- After upgrade all master authentication and password changes go through Edge.
alter function public.laute_change_password(text,text,text) rename to laute_change_password_bcrypt_legacy;
revoke all on function public.laute_change_password_bcrypt_legacy(text,text,text) from public,anon,authenticated;
create function public.laute_change_password(p_token text,p_old_password text,p_new_password text)
returns jsonb language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare algorithm text;
begin
  if public.laute_check_session(p_token) is distinct from true then
    return jsonb_build_object('success',false,'error','Сессия недействительна');
  end if;
  select left(password_hash,7) into algorithm from public.laute_admin_auth where id='master' for update;
  if algorithm='scrypt$' then
    return jsonb_build_object('success',false,'error','Обнови страницу CMS для смены пароля');
  end if;
  return public.laute_change_password_bcrypt_legacy(p_token,p_old_password,p_new_password);
end $$;
revoke all on function public.laute_change_password(text,text,text) from public;
grant execute on function public.laute_change_password(text,text,text) to anon,authenticated;

CREATE OR REPLACE FUNCTION public.laute_login(p_password text, p_ip text DEFAULT NULL::text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $function$
DECLARE
  v_auth public.laute_admin_auth%ROWTYPE;
  v_token text;
  v_wait_mins integer;
  v_attempts integer;
BEGIN
  SELECT * INTO v_auth
  FROM public.laute_admin_auth
  WHERE id = 'master'
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Пароль администратора не настроен');
  END IF;

  IF v_auth.password_hash LIKE 'scrypt$%' THEN
    RETURN jsonb_build_object('success',false,'error','Обнови страницу CMS для входа');
  END IF;

  IF v_auth.locked_until IS NOT NULL AND v_auth.locked_until > now() THEN
    v_wait_mins := CEIL(EXTRACT(EPOCH FROM (v_auth.locked_until - now())) / 60);
    RETURN jsonb_build_object('success', false, 'error',
      'Слишком много неудачных попыток входа. Доступ заблокирован на ' || v_wait_mins || ' мин.');
  END IF;

  -- An expired lock starts a fresh set of five attempts.
  IF v_auth.locked_until IS NOT NULL THEN
    v_auth.failed_attempts := 0;
  END IF;

  IF v_auth.password_hash = crypt(p_password, v_auth.password_hash) THEN
    UPDATE public.laute_admin_auth
    SET failed_attempts = 0, locked_until = NULL, updated_at = now()
    WHERE id = 'master';

    v_token := encode(gen_random_bytes(32), 'hex');
    INSERT INTO public.laute_admin_sessions (token, expires_at, ip_address)
    VALUES (v_token, now() + interval '7 days', p_ip);

    INSERT INTO public.laute_audit_log (id, action, action_title, summary, details, session_id)
    VALUES (
      'log-' || floor(extract(epoch from now()) * 1000)::text || '-' || substr(md5(random()::text), 1, 5),
      'LOGIN_SUCCESS', 'Успешный вход в панель управления',
      'Авторизована сессия ' || substr(v_token, 1, 8),
      COALESCE('IP: ' || p_ip, 'IP: неизвестен'), substr(v_token, 1, 8)
    );

    RETURN jsonb_build_object(
      'success', true,
      'token', v_token,
      'session', jsonb_build_object(
        'id', 'laute_sess_' || substr(v_token, 1, 8),
        'role', 'admin',
        'title', 'Администратор LAUTE',
        'createdAt', now()
      )
    );
  END IF;

  v_attempts := COALESCE(v_auth.failed_attempts, 0) + 1;
  IF v_attempts >= 5 THEN
    UPDATE public.laute_admin_auth
    SET failed_attempts = v_attempts, locked_until = now() + interval '15 minutes', updated_at = now()
    WHERE id = 'master';

    INSERT INTO public.laute_audit_log (id, action, action_title, summary, details)
    VALUES (
      'log-' || floor(extract(epoch from now()) * 1000)::text || '-' || substr(md5(random()::text), 1, 5),
      'LOGIN_LOCKOUT', 'Блокировка доступа',
      'Превышено количество попыток входа (5)',
      COALESCE('IP: ' || p_ip, 'IP: неизвестен')
    );

    RETURN jsonb_build_object('success', false, 'error',
      'Превышено количество попыток (5). Вход заблокирован на 15 минут.');
  END IF;

  UPDATE public.laute_admin_auth
  SET failed_attempts = v_attempts, locked_until = NULL, updated_at = now()
  WHERE id = 'master';

  RETURN jsonb_build_object('success', false, 'error',
    'Неверный пароль. Осталось попыток: ' || (5 - v_attempts));
END;
$function$;

commit;
