import { getRegionConfig } from '../data/regionsData.js';
import { isInquiryEmail, validateInquiryRouting } from './inquiryRouting.js';

export const phoneHref = value => 'tel:' + String(value || '').replace(/[^+\d]/g, '');
export const isContactPhone = value => /^\+?[\d\s().-]+$/.test(String(value || '').trim())
  && String(value).replace(/\D/g, '').length >= 7
  && String(value).replace(/\D/g, '').length <= 15;

export function getPublicContacts(content) {
  const footer = content?.footer;
  return {
    phones: footer?.phones ?? [{ label: 'Отдел продаж', number: '+7 (983) 310-56-26' }],
    emails: footer?.emails ?? [{ label: 'Оптовый отдел', email: 'opt@laute.ltd' }],
    privacyEmail: footer?.privacyEmail ?? 'nsk@laute.ltd',
  };
}

export const getRegionalContacts = (content, region) => ({
  ...getRegionConfig(region), ...content?.regionalContacts?.[region],
});

export function validateSiteContacts(content) {
  validateInquiryRouting(content?.inquiryRouting);
  const contacts = getPublicContacts(content);
  for (const { number } of contacts.phones) {
    if (number && !isContactPhone(number)) throw new Error('Проверь телефоны: нужен номер из 7–15 цифр, допустимы +, пробелы, скобки и дефис.');
  }
  for (const { email } of contacts.emails) {
    if (email && !isInquiryEmail(email)) throw new Error('Проверь публичные email: нужен один корректный адрес в каждом поле.');
  }
  if (!isInquiryEmail(contacts.privacyEmail)) throw new Error('Проверь email для обращений по персональным данным.');
  for (const row of Object.values(content?.regionalContacts || {})) {
    for (const key of ['primaryPhone', 'altPhone']) if (row[key] && !isContactPhone(row[key])) throw new Error('Проверь телефоны региональных контактов.');
    for (const key of ['primaryEmail', 'altEmail', 'serviceEmail']) if (row[key] && !isInquiryEmail(row[key])) throw new Error('Проверь email региональных контактов.');
  }
}
