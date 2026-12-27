update laute_buy_private.points
set data=data-'extraEmail', published_data=published_data-'extraEmail',
    revision=revision+1, updated_at=now()
where territory_id='novosibirsk' and lower(published_data->>'extraEmail')='service@laute.ltd';

update laute_buy_private.points
set data=data || '{"email":"Pro_d@laute.ltd"}'::jsonb,
    published_data=published_data || '{"email":"Pro_d@laute.ltd"}'::jsonb,
    revision=revision+1,updated_at=now()
where territory_id='wenzhou' and status='published';

update public.laute_site_content s set data=jsonb_set(s.data,'{footer,emails}',
  (select jsonb_agg(case when lower(item->>'email')='service@laute.ltd'
   then '{"label":"Международные контакты","email":"Pro_d@laute.ltd"}'::jsonb else item end order by ord)
   from jsonb_array_elements(s.data#>'{footer,emails}') with ordinality as x(item,ord))),
  updated_at=now()
where id in ('draft','published') and jsonb_typeof(data#>'{footer,emails}')='array';
