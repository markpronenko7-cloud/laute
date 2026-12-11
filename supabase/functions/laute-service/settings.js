
export const languages = ['ru', 'kz', 'en'];
export const tr = (ru, kz, en) => ({ ru, kz, en });
export const local = (value, lang) => value?.[lang] || value?.ru || '';
export const types = ['mixer', 'cabin'];
export const maxBytes = 30 * 1024 * 1024;
export const fileTypes = {
  'image/jpeg': 'JPG', 'image/png': 'PNG', 'image/webp': 'WebP', 'image/heic': 'HEIC',
  'video/mp4': 'MP4', 'video/quicktime': 'MOV', 'application/pdf': 'PDF'
};
export const rules = ['international_phone', 'wechat_id', 'max_contact', 'email'];
export const emailValid = value => typeof value === 'string' && value.length <= 254 &&
  /^[a-z0-9.!#$%&'*+/=?^_{}|~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i.test(value);

function channel(id, title, rule, hint) {
  return { id, title, rule, hint, input: rule === 'email' ? 'email' : rule === 'international_phone' ? 'tel' : 'text' };
}

const phoneHint = tr('Номер в приложении с кодом страны', 'Қосымшадағы ел коды бар нөмір', 'Number linked to the app, with country code');
const channels = [
  channel('whatsapp', tr('WhatsApp', 'WhatsApp', 'WhatsApp'), 'international_phone', phoneHint),
  channel('wechat', tr('WeChat', 'WeChat', 'WeChat'), 'wechat_id', tr('Твой WeChat ID', 'WeChat идентификаторы', 'Your WeChat ID')),
  channel('max', tr('MAX', 'MAX', 'MAX'), 'max_contact', tr('Номер с кодом страны или ссылка на профиль MAX', 'Ел коды бар нөмір немесе MAX профилінің сілтемесі', 'Number with country code or MAX profile link')),
  channel('botim', tr('BOTIM', 'BOTIM', 'BOTIM'), 'international_phone', phoneHint),
  channel('email', tr('Электронная почта', 'Электрондық пошта', 'Email'), 'email', tr('Адрес для ответа', 'Жауап алатын мекенжай', 'Email address for replies'))
];

const country = (id, name, channels) => ({ id, name, channels, active: true, email: '', staff_id: '', warranty: '' });
const item = (id, ru, kz, en) => ({ id, label: tr(ru, kz, en), active: true });
const field = (id, label, required, hint = tr('', '', '')) => ({ id, label, required, hint, enabled: true });
const model = tr('Модель или артикул', 'Модель немесе артикул', 'Model or SKU');
const description = tr('Описание неисправности', 'Ақаудың сипаттамасы', 'Describe the issue');

export const defaults = {
  accepting: false, fallback: '', hours: 36, channels,
  countries: [
    country('RU', tr('РФ', 'РФ', 'Russia'), ['whatsapp', 'wechat', 'max', 'email']),
    country('KZ', tr('Казахстан', 'Қазақстан', 'Kazakhstan'), ['whatsapp', 'email']),
    country('CN', tr('Китай', 'Қытай', 'China'), ['whatsapp', 'wechat', 'email']),
    country('AE', tr('ОАЭ', 'БАӘ', 'UAE'), ['whatsapp', 'botim', 'email']),
    country('US', tr('США', 'АҚШ', 'United States'), ['whatsapp', 'email'])
  ],
  forms: {
    mixer: {
      intro: tr('Опишите, что произошло со смесителем. Специалист LAUTE ответит в течение {hours} часов в рабочие дни.', 'Араластырғышта не болғанын сипаттаңыз. LAUTE маманы жұмыс күндері {hours} сағат ішінде жауап береді.', 'Tell us what happened to your faucet. A LAUTE specialist will respond within {hours} hours on business days.'),
      submit: tr('Отправить обращение', 'Өтініш жіберу', 'Submit service request'),
      success: tr('Обращение получено. Специалист LAUTE ответит в течение {hours} часов в рабочие дни. Выбранный способ связи: {channel}', 'Өтініш қабылданды. LAUTE маманы жұмыс күндері {hours} сағат ішінде жауап береді. Таңдалған байланыс арнасы: {channel}', 'Request received. A LAUTE specialist will respond within {hours} hours on business days. Your selected contact method: {channel}'),
      fields: [
        field('name', tr('Имя', 'Есіміңіз', 'Name'), true),
        field('store', tr('Название и адрес магазина', 'Дүкен атауы мен мекенжайы', 'Store name and address'), true, tr('Город, магазин или сайт продавца', 'Қала, дүкен немесе сатушының сайты', 'City, store or seller’s website')),
        field('date', tr('Дата покупки', 'Сатып алу күні', 'Purchase date'), true),
        field('brand', tr('Бренд', 'Бренд', 'Brand'), true),
        field('model', model, true),
        field('reason', tr('Что произошло?', 'Не болды?', 'What happened?'), true),
        field('description', description, true),
        field('files', tr('Чек, общий вид изделия, фото или видео неисправности', 'Түбіртек, бұйымның жалпы көрінісі, ақаудың фотосы немесе бейнесі', 'Receipt, product overview, photo or video of the issue'), false)
      ],
      files: { types: Object.keys(fileTypes), count: 6, mb: 15 },
      reasons: [
        item('body', 'Течёт корпус', 'Корпустан су ағады', 'Body leak'),
        item('handle', 'Течёт из-под ручки', 'Тұтқа астынан су ағады', 'Leak under the handle'),
        item('diverter', 'Течёт переключатель душа', 'Душ ауыстырып-қосқышынан су ағады', 'Shower diverter leak'),
        item('water', 'Не регулируется вода', 'Су реттелмейді', 'Water cannot be adjusted'),
        item('switch', 'Не переключается душ', 'Душ режимі ауыспайды', 'Shower does not switch'),
        item('sprayer', 'Проблема с лейкой', 'Душ басында ақау бар', 'Shower head issue'),
        item('hose', 'Проблема со шлангом', 'Шлангіде ақау бар', 'Hose issue'),
        item('other', 'Другое', 'Басқа', 'Other')
      ],
      resolutions: [
        item('part', 'Досыл детали', 'Бөлшекті қосымша жіберу', 'Send the part'),
        item('replace', 'Замена смесителя целиком', 'Араластырғышты толық ауыстыру', 'Replace the faucet'),
        item('plumber', 'Выезд местного сантехника для профилактики при наличии возможности', 'Мүмкіндік болса, профилактикаға жергілікті сантехникті жіберу', 'Arrange a local plumber for maintenance if available'),
        item('return', 'Направление на возврат через магазин покупки', 'Сатып алған дүкен арқылы қайтаруға жіберу', 'Refer to the original retailer for a return')
      ]
    },
    cabin: {
      intro: tr('Вопрос по монтажу душевой кабины? По вопросам сборки, герметизации и регулировки дверей обратитесь к мастеру или организации, выполнившей монтаж. LAUTE не выполняет монтаж душевых кабин.', 'Душ кабинасын орнату бойынша сұрағыңыз бар ма? Құрастыру, саңылауларды бітеу немесе есіктерді реттеу үшін кабинаны орнатқан маманға немесе ұйымға жүгініңіз. LAUTE душ кабиналарын орнатпайды.', 'Need help installing a shower enclosure? For assembly, sealing or door adjustment, contact the installer or company that did the work. LAUTE does not install shower enclosures.'),
      submit: tr('Запросить цену и наличие', 'Бағасы мен бар-жоғын сұрау', 'Ask for price and availability'),
      success: tr('Запрос получен. Мы уточним наличие и цену детали и ответим через выбранный канал связи.', 'Сұрау қабылданды. Бөлшектің бағасы мен бар-жоғын анықтап, таңдалған байланыс арнасы арқылы жауап береміз.', 'Request received. We’ll check the part’s availability and price and reply through your selected contact method.'),
      fields: [
        field('model', model, true, tr('Если модель неизвестна, приложите фото детали', 'Моделі белгісіз болса, бөлшектің фотосын тіркеңіз', 'Attach a photo of the part if you don’t know the model')),
        field('description', tr('Название или описание нужной детали', 'Қажетті бөлшектің атауы немесе сипаттамасы', 'Name or description of the part'), true),
        field('files', tr('Фото детали', 'Бөлшектің фотосы', 'Photo of the part'), false)
      ],
      files: { types: Object.keys(fileTypes).filter(type => type.startsWith('image/')), count: 3, mb: 10 }
    }
  }
};

const international = value => /^\+[1-9]\d{6,14}$/.test(value.replace(/[\s()-]/g, ''));
export function validContact(value, rule) {
  if (!value || value.length > 254) return false;
  if (rule === 'international_phone') return international(value);
  if (rule === 'email') return emailValid(value);
  if (rule === 'wechat_id') return /^[a-zA-Z][a-zA-Z0-9_-]{5,19}$/.test(value);
  return rule === 'max_contact' && (international(value) || /^https:\/\/max\.ru\/[a-zA-Z0-9][a-zA-Z0-9_/-]{1,180}$/.test(value));
}

const httpsLink = value => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname.includes('.') && !url.username && !url.password;
  } catch { return false; }
};
const isText = (value, max = 1500) => typeof value === 'string' && value.length <= max;
const translated = (value, optional = false) => languages.every(lang =>
  isText(value?.[lang]) && (optional || value[lang].trim()));
const uniqueIds = (rows, pattern, max) => Array.isArray(rows) && rows.length <= max &&
  rows.every(row => typeof row?.id === 'string' && pattern.test(row.id)) &&
  new Set(rows.map(row => row.id)).size === rows.length;

export function settingsError(config, publishing = false) {
  if (!config || typeof config.accepting !== 'boolean' || !isText(config.fallback, 254) ||
    (config.fallback && !emailValid(config.fallback)) || (publishing && !config.fallback)) return 'fallback';
  if (!Number.isInteger(config.hours) || config.hours < 1 || config.hours > 720) return 'hours';
  if (!uniqueIds(config.channels, /^[a-z][a-z0-9_-]{0,30}$/, 30) ||
    !config.channels.every(c => translated(c.title) && translated(c.hint) && rules.includes(c.rule) &&
      ['tel', 'text', 'email'].includes(c.input))) return 'channels';
  if (!uniqueIds(config.countries, /^[A-Z]{2}$/, 100) || !config.countries.length) return 'countries';
  for (const c of config.countries) {
    if (!translated(c.name) || typeof c.active !== 'boolean' || !isText(c.email, 254) ||
      (c.email && !emailValid(c.email)) || !isText(c.warranty, 1000) || (c.warranty && !httpsLink(c.warranty)) ||
      !isText(c.staff_id, 16) || (c.staff_id && !/^[a-f0-9]{16}$/.test(c.staff_id)) ||
      !Array.isArray(c.channels) || new Set(c.channels).size !== c.channels.length ||
      c.channels.some(id => !config.channels.some(ch => ch.id === id)) ||
      (publishing && c.active && !c.channels.length)) return 'country:' + c.id;
    if (publishing && config.accepting && c.active && !c.warranty) return 'warranty:' + c.id;
  }
  for (const type of types) {
    const form = config.forms?.[type];
    if (!form || !translated(form.intro) || !translated(form.submit) || !translated(form.success) ||
      !uniqueIds(form.fields, /^[a-z]+$/, 12) || form.fields.length !== defaults.forms[type].fields.length ||
      !form.fields.every(f => defaults.forms[type].fields.some(d => d.id === f.id) &&
        translated(f.label) && translated(f.hint, true) && typeof f.enabled === 'boolean' && typeof f.required === 'boolean') ||
      !Number.isInteger(form.files?.count) || form.files.count < 1 || form.files.count > 8 ||
      !Number.isInteger(form.files?.mb) || form.files.mb < 1 || form.files.mb > 20 ||
      !Array.isArray(form.files?.types) || !form.files.types.length ||
      form.files.types.some(mime => !Object.hasOwn(fileTypes, mime))) return type;
    if (type === 'mixer') {
      if (!languages.every(lang => form.intro[lang].includes('{hours}') && form.success[lang].includes('{hours}') &&
        form.success[lang].includes('{channel}'))) return 'mixer_templates';
      if (![form.reasons, form.resolutions].every(list => uniqueIds(list, /^[a-z][a-z0-9_-]{0,39}$/, 60) &&
        list.some(entry => entry.active) && list.every(entry => translated(entry.label) && typeof entry.active === 'boolean'))) return 'options';
    }
    const model = form.fields.find(f => f.id === 'model');
    const files = form.fields.find(f => f.id === 'files');
    if (model.enabled && files.enabled && !form.files.types.some(m => m.startsWith('image/'))) return type;
  }
  return '';
}

export function publicSettings(config, brands) {
  return {
    accepting: config.accepting,
    hours: config.hours,
    countries: config.countries.filter(c => c.active).map(({ id, name, channels, warranty }) => ({ id, name, channels, warranty })),
    channels: config.channels,
    forms: {
      mixer: { ...config.forms.mixer, reasons: config.forms.mixer.reasons.filter(r => r.active), resolutions: undefined },
      cabin: config.forms.cabin
    },
    brands
  };
}
