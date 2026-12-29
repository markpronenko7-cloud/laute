export const offices = [
  {
    "id": "almaty",
    "title": "Алматы / Almaty / Алматы",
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
    "whatsapp": true
  },
  {
    "id": "astana",
    "title": "Астана / Astana / Астана",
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
    "whatsapp": true
  },
  {
    "id": "oskemen",
    "title": "Усть-Каменогорск / Oskemen / Өскемен",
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
    "whatsapp": true
  },
  {
    "id": "novosibirsk",
    "title": "Новосибирск / Novosibirsk / Новосібір",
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
    "whatsapp": true
  },
  {
    "id": "tomsk",
    "title": "Томск / Tomsk / Томск",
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
    "whatsapp": false
  }
];

export function officeCard(office, lang = 'ru') {
  return { ...office, closedToVisitors: true, desc: office.names[lang] + ' · ' + office.title.split(' / ')[0] + ', ' + office.address };
}

export const internationalEmail = 'Pro_d@laute.ltd';

export const noVisitors = {
  ru: 'Приёма посетителей и самовывоза нет. Свяжитесь с нами по телефону или почте.',
  en: 'No visitors or collection. Please contact us by phone or email.',
  kz: 'Келушілерді қабылдамаймыз. Өзіңіз алып кете алмайсыз. Телефон немесе пошта арқылы хабарласыңыз.'
};

export function findOffice(point) {
  return offices.find(o => o.id === point.territory_id &&
    (point.kind === 'office' || point.kind === 'warehouse') &&
    (point.data.address === o.address || point.data.phone?.replace(/\D/g,'') === o.phone.replace(/\D/g,'')));
}
