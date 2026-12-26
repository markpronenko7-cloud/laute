-- The existing CMS uses password sessions, not Supabase Auth users.
create or replace function public.laute_import_regional_catalog(p_token text,p_region text,p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  item jsonb; patch jsonb; sku text; previous public.laute_products%rowtype;
  result jsonb; snapshot text := 'regional_' || gen_random_uuid();
begin
  if public.laute_check_session(p_token) is not true then raise exception 'Сессия недействительна'; end if;
  if p_region is null or p_region not in ('kz','siberia','moscow','usa','uae','china')
    or jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 5000
    then raise exception 'Проверь регион и число строк'; end if;
  lock table public.laute_products in share row exclusive mode;
  insert into public.laute_backups(id,backup_type,description,data,session_id)
    select snapshot,'catalog_import','До регионального импорта '||p_region,
    coalesce(jsonb_agg(to_jsonb(p)),'[]'),substr(p_token,1,8) from public.laute_products p;
  for item in select value from jsonb_array_elements(p_rows) loop
    sku := upper(trim(item->>'article'));
    patch := item->'patch';
    if coalesce(sku,'')='' or jsonb_typeof(patch) is distinct from 'object'
      or patch - array['name','category','brand','collection','subcategory','description','price','currency','status','photo1'] <> '{}'
      or (patch ? 'photo1' and coalesce(patch->>'photo1','') !~ '^https://[a-z0-9]+[.]supabase[.]co/storage/v1/object/public/laute-media/[a-f0-9-]+[.](jpg|jpeg|png|webp)$')
      or (patch ? 'status' and coalesce(patch->>'status','') not in ('АКТИВЕН','СКРЫТ'))
      or (patch ? 'price' and (jsonb_typeof(patch->'price') <> 'number' or (patch->>'price')::numeric < 0))
      then raise exception 'Ошибка данных для %',sku; end if;
    select * into previous from public.laute_products where upper(trim(article))=sku;
    if found then
      if previous.updated_at is distinct from (item->>'version')::timestamptz then
        raise exception 'Товар % изменился. Загрузи файл повторно',sku;
      end if;
    else
      if item->>'version' is not null or coalesce(trim(patch->>'name'),'')='' or coalesce(trim(patch->>'category'),'')='' then
        raise exception 'Для нового товара % нужны название и категория',sku;
      end if;
      result := public.laute_save_product(p_token, (patch - 'photo1') || jsonb_build_object('article',sku,'status','СКРЫТ','price',0));
      if result->>'success' is distinct from 'true' then raise exception '%',result->>'error'; end if;
    end if;
    update public.laute_products set regional_catalog = case when patch='{}' then regional_catalog - p_region
      else jsonb_set(regional_catalog,array[p_region],patch) end, updated_at=clock_timestamp()
      where upper(trim(article))=sku;
    if not found then raise exception 'Не найден товар %',sku; end if;
  end loop;
  return jsonb_build_object('success',true,'backupId',snapshot);
end $$;
revoke all on function public.laute_import_regional_catalog(text,text,jsonb) from public;
grant execute on function public.laute_import_regional_catalog(text,text,jsonb) to anon,authenticated;
