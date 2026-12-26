-- Both previews must refer to the same snapshot. The first import locks the
-- product table until both calls commit. Any failure rolls both regions back.
create function public.laute_publish_russian_catalogs(p_token text, p_siberia jsonb, p_moscow jsonb)
returns jsonb language plpgsql security invoker set search_path = pg_catalog, public, pg_temp as $$
declare
  first_result jsonb;
  second_result jsonb;
  adjusted jsonb;
begin
  first_result := public.laute_import_regional_catalog(p_token, 'siberia', p_siberia);
  if first_result->>'success' is distinct from 'true' then raise exception 'Не удалось сохранить каталог Сибири'; end if;

  if exists (
    select 1 from jsonb_array_elements(p_moscow) m
    join jsonb_array_elements(p_siberia) s on m->>'article'=s->>'article'
    where m->>'version' is distinct from s->>'version'
  ) then raise exception 'Данные регионов различаются по времени. Загрузи файл повторно.'; end if;

  select jsonb_agg(case when s.value is null then m.value
    else m.value || jsonb_build_object('version',p.updated_at) end)
  into adjusted
  from jsonb_array_elements(p_moscow) m
  left join jsonb_array_elements(p_siberia) s on m.value->>'article'=s.value->>'article'
  left join public.laute_products p on upper(trim(p.article))=m.value->>'article';

  second_result := public.laute_import_regional_catalog(p_token, 'moscow', adjusted);
  if second_result->>'success' is distinct from 'true' then raise exception 'Не удалось сохранить каталог Москвы'; end if;
  return first_result;
end $$;
revoke all on function public.laute_publish_russian_catalogs(text,jsonb,jsonb) from public;
grant execute on function public.laute_publish_russian_catalogs(text,jsonb,jsonb) to anon,authenticated;
