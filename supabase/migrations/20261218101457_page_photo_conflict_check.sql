-- Keep the existing RPC, grants, session check and backups. For photo edits,
-- compare the snapshot under the same row lock that protects the write.
CREATE OR REPLACE FUNCTION public.laute_save_custom_pages(p_token text, p_pages jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_previous jsonb;
  v_index integer;
BEGIN
  IF public.laute_check_session(p_token) IS NOT TRUE THEN
    RAISE EXCEPTION 'Сессия недействительна';
  END IF;
  SELECT pages INTO v_previous FROM public.laute_custom_pages WHERE id='current' FOR UPDATE;
  IF p_pages->>'operation' = 'page_photo' THEN
    SELECT ordinality - 1 INTO v_index
      FROM jsonb_array_elements(v_previous) WITH ORDINALITY AS entry(page, ordinality)
      WHERE page = p_pages->'previous';
    IF v_index IS NULL OR p_pages->'next'->>'id' IS NULL
        OR p_pages->'next'->>'id' IS DISTINCT FROM p_pages->'previous'->>'id'
        OR p_pages->'next'->>'slug' IS DISTINCT FROM p_pages->'previous'->>'slug'
        OR p_pages->'next'->>'status' IS DISTINCT FROM p_pages->'previous'->>'status' THEN
      RAISE EXCEPTION 'Страница изменилась. Обнови данные перед заменой.';
    END IF;
    p_pages := jsonb_set(v_previous, ARRAY[v_index::text], p_pages->'next', false);
  END IF;
  IF jsonb_typeof(p_pages) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Ожидается массив страниц'; END IF;
  INSERT INTO public.laute_backups(id,backup_type,description,data,session_id)
    VALUES('pages_'||gen_random_uuid(),'pages_update','Страницы до сохранения',coalesce(v_previous,'[]'::jsonb),substr(p_token,1,8));
  INSERT INTO public.laute_custom_pages(id,pages,updated_at) VALUES('current',p_pages,now())
    ON CONFLICT(id) DO UPDATE SET pages=excluded.pages,updated_at=now();
  RETURN jsonb_build_object('success',true);
END $$;
