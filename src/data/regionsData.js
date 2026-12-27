/**
 * Централизованная конфигурация региональной структуры LAUTE
 * Список регионов: Сибирь, РФ | Казахстан | ОАЭ | США | Китай
 */

export const REGIONS_CONFIG = [
  {
    id: 'siberia',
    names: {
      ru: 'Сибирь, Россия',
      kz: 'Сібір, Ресей',
      en: 'Siberia, Russia'
    },
    office: 'Новосибирск, ул. Мира, 58а, офис 23',
    primaryPhone: '+7 913 007 3084',
    altPhones: [],
    primaryEmail: 'finman@laute.ltd',
    altEmail: 'finman@laute.ltd',
    responsibleManager: 'Оксана (рук. отдела продаж)',
    serviceEmail: 'finman@laute.ltd'
  },
  {
    id: 'moscow',
    names: {
      ru: 'Москва, Россия',
      kz: 'Мәскеу, Ресей',
      en: 'Moscow, Russia'
    },
    office: 'Россия, г. Москва, складской комплекс Юг',
    primaryPhone: '+7 (983) 310-56-26',
    altPhones: ['+7 (913) 203-07-37'],
    primaryEmail: 'Pro_d@laute.ltd',
    altEmail: 'Pro_d@laute.ltd',
    responsibleManager: 'Отдел поставок Москва и Центр',
    serviceEmail: 'msk@laute.ltd'
  },
  {
    id: 'kz',
    names: {
      ru: 'Казахстан',
      kz: 'Қазақстан',
      en: 'Kazakhstan'
    },
    office: 'Алматы, ул. А. Ф. Бережинского, 7',
    primaryPhone: '+7 771 162 4758',
    altPhones: [],
    primaryEmail: 'KZ@Laute.Ltd',
    altEmail: 'KZ@Laute.Ltd',
    responsibleManager: 'Экспортное направление LAUTE (РК)',
    serviceEmail: 'KZ@Laute.Ltd'
  },
  {
    id: 'almaty',
    names: {
      ru: 'Алматы',
      kz: 'Алматы',
      en: 'Almaty'
    },
    office: 'Алматы, ул. А. Ф. Бережинского, 7',
    primaryPhone: '+7 771 162 4758',
    altPhones: [],
    primaryEmail: 'KZ@Laute.Ltd',
    altEmail: 'KZ@Laute.Ltd',
    responsibleManager: 'Складской комплекс Алматы',
    serviceEmail: 'KZ@Laute.Ltd'
  },
  {
    id: 'uae',
    names: {
      ru: 'ОАЭ',
      kz: 'БАӘ',
      en: 'UAE'
    },
    office: 'LAUTE International Coordination (UAE / MENA)',
    primaryPhone: '+7 (983) 310-56-26',
    altPhones: [],
    primaryEmail: 'Pro_d@laute.ltd',
    altEmail: 'Pro_d@laute.ltd',
    responsibleManager: 'International B2B Department',
    serviceEmail: 'opt@laute.ltd'
  },
  {
    id: 'usa',
    names: {
      ru: 'США',
      kz: 'АҚШ',
      en: 'USA'
    },
    office: 'LAUTE North America Coordination',
    primaryPhone: '+7 (983) 310-56-26',
    altPhones: [],
    primaryEmail: 'Pro_d@laute.ltd',
    altEmail: 'Pro_d@laute.ltd',
    responsibleManager: 'North America Trade Coordinator',
    serviceEmail: 'opt@laute.ltd'
  },
  {
    id: 'china',
    names: {
      ru: 'Китай',
      kz: 'Қытай',
      en: 'China'
    },
    office: 'LAUTE Manufacturing & Export Hub',
    primaryPhone: '+7 (983) 310-56-26',
    altPhones: [],
    primaryEmail: 'Pro_d@laute.ltd',
    altEmail: 'Pro_d@laute.ltd',
    responsibleManager: 'APAC Export Coordination',
    serviceEmail: 'opt@laute.ltd'
  }
];

export const DEFAULT_REGION_ID = 'siberia';

export const getRegionConfig = (regionId) => {
  return REGIONS_CONFIG.find((r) => r.id === regionId) || REGIONS_CONFIG[0];
};

export const getRegionName = (regionId, lang = 'ru') => {
  const reg = getRegionConfig(regionId);
  return reg.names[lang] || reg.names.ru;
};

// Enquiry choices are broader than the warehouse and site-region selectors.
export const PARTNER_REGIONS = [
  { id: 'siberia', names: { ru: 'Сибирь', en: 'Siberia', kz: 'Сібір' } },
  ...['kz', 'uae', 'usa', 'china'].map(id => REGIONS_CONFIG.find(region => region.id === id)),
  { id: 'other', names: { ru: 'Другое', en: 'Other', kz: 'Басқа' } }
];

export const getPartnerRegion = region => region === 'almaty' ? 'kz'
  : PARTNER_REGIONS.some(option => option.id === region) ? region : 'other';
