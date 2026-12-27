insert into laute_buy_private.territories(id,kind,parent_id,country,names,aliases)
values ('astana','city','KZ','KZ','{"ru":"Астана","kz":"Астана","en":"Astana"}',array['Нур-Султан']) on conflict do nothing;
with offices as (
 select * from jsonb_to_recordset('[
 {
  "city": "almaty",
  "details": {
   "names": {
    "ru": "Главный офис-склад по Центральной Азии и Сибири",
    "en": "Central Asia and Siberia head office & warehouse",
    "kz": "Орталық Азия және Сібір бойынша бас кеңсе-қойма"
   },
   "address": "ул. А. Ф. Бережинского, 7",
   "lat": 43.357183,
   "lng": 76.905391,
   "phone": "+7 771 162 4758",
   "email": "KZ@Laute.Ltd",
   "whatsapp": true,
   "name": "Главный офис-склад по Центральной Азии и Сибири"
  }
 },
 {
  "city": "astana",
  "details": {
   "names": {
    "ru": "Региональный офис",
    "en": "Regional office",
    "kz": "Өңірлік кеңсе"
   },
   "address": "ул. Сыганак, 54А, БЦ «А», офис 12008/3",
   "lat": 51.124142,
   "lng": 71.418113,
   "phone": "+7 771 162 4758",
   "email": "KZ@Laute.Ltd",
   "whatsapp": true,
   "name": "Региональный офис"
  }
 },
 {
  "city": "oskemen",
  "details": {
   "names": {
    "ru": "Региональное представительство-склад",
    "en": "Regional office & warehouse",
    "kz": "Өңірлік өкілдік-қойма"
   },
   "address": "ул. Сатпаева, 39",
   "lat": 49.915883,
   "lng": 82.631199,
   "phone": "+7 777 316 3361",
   "email": "smesitelukpopovaleksandr@gmail.com",
   "whatsapp": true,
   "name": "Региональное представительство-склад"
  }
 },
 {
  "city": "novosibirsk",
  "details": {
   "names": {
    "ru": "Региональное представительство-склад",
    "en": "Regional office & warehouse",
    "kz": "Өңірлік өкілдік-қойма"
   },
   "address": "ул. Мира, 58а, офис 23",
   "lat": 54.962059,
   "lng": 82.924023,
   "phone": "+7 913 007 3084",
   "email": "finman@laute.ltd",
   "extraEmail": "service@laute.Ltd",
   "whatsapp": true,
   "name": "Региональное представительство-склад"
  }
 },
 {
  "city": "tomsk",
  "details": {
   "names": {
    "ru": "Региональный офис",
    "en": "Regional office",
    "kz": "Өңірлік кеңсе"
   },
   "address": "пр. Фрунзе, 240а, стр. 14",
   "lat": 56.47881,
   "lng": 85.023664,
   "phone": "+7 952 802-55-99",
   "email": "Tomsk@laute.Ltd",
   "whatsapp": false,
   "name": "Региональный офис"
  }
 }
]') as o(city text,details jsonb)
), updated as (
 update laute_buy_private.points p set data=p.data||details,published_data=p.published_data||details,
 revision=revision+1,updated_at=now() from offices where p.territory_id=city and
 p.id in ('f622b414-487c-47e3-89b8-0dfb6f4b4b17','90fb9aa3-d16e-46b5-90cf-42cc2fff5e16') returning p.id
)
insert into laute_buy_private.points(territory_id,kind,status,data,published_data)
select city,'office','published',body,body from offices,
lateral (select details||'{"pickup":false,"functions":["representative"]}'::jsonb body) x
where city in ('astana','oskemen','tomsk');
update public.laute_site_content set data=jsonb_set(jsonb_set(data,'{footer,phones}',
 '[{"label":"Новосибирск","number":"+7 913 007 3084","tel":"+79130073084"},{"label":"Алматы и Астана","number":"+7 771 162 4758","tel":"+77711624758"}]'),
 '{footer,emails}','[{"label":"Оптовый отдел","email":"opt@laute.ltd"},{"label":"Новосибирск","email":"finman@laute.ltd"},{"label":"Алматы и Астана","email":"KZ@Laute.Ltd"},{"label":"Сервис","email":"service@laute.Ltd"}]'),updated_at=now()
where id in ('draft','published') and data#>>'{footer,phones,0,tel}'='+79833105626';
update public.laute_warehouses set address=case id when 'almaty' then 'г. Алматы, ул. А. Ф. Бережинского, 7' else 'г. Новосибирск, ул. Мира, 58а, офис 23' end, updated_at=now()
where id in ('almaty','novosibirsk');
