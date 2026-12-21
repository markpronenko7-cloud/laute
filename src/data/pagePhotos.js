import { getCompanyBlocks, getCompanyMilestones, getVisibleCompanyProcesses, getCompanyProcessMedia } from './factoryStory.js';
import { getPublishedPage } from '../utils/pagePublication.js';

export const pageNames = {
  home: 'Главная', catalog: 'Каталог', partners: 'Стать партнёром',
  'where-to-buy': 'Где купить', service: 'Первый цифровой сервис', company: 'О компании',
};

const fixed = {
  service: [
    ['cover', 'Обложка', 'Фон за заголовком', 'campaign/hero-six.webp'],
    ['mixer', 'Выбор изделия', 'Смеситель · слева, на телефоне первый', 'products/trump123gq.webp'],
    ['cabin', 'Выбор изделия', 'Душевая кабина · справа, на телефоне вторая', 'products/model-3.webp'],
  ],
  catalog: [['sky', 'Коллекция SKY', 'Баннер перед категориями', 'campaign/sky.webp','catalog-1']],
  'where-to-buy': [['showroom', 'Где купить', 'Фон за заголовком', 'partnership/laute-showroom.webp']],
  partners: [
    ['solana', 'Стать партнёром', 'Solana · справа от заголовка', 'campaign/partner-solana.webp'],
    ['design', 'Дизайн', 'Работа над коллекцией', 'partnership/design-study.webp'],
    ...['ETH103DGQ', 'SOL102Y', 'TRUMP194'].map((article, i) =>
      [article, 'Модели', 'Карточка ' + (i + 1) + ' · ' + article, 'partnership/' + article.toLowerCase() + '.webp']),
  ],
  home: [
    ...['LAUTE Trump', 'LAUTE Link', 'LAUTE Model-1', 'Технологии и материалы · Solana'].map((title, i) =>
      ['collectionssection-4:' + i, 'Коллекции LAUTE', 'Карточка ' + (i + 1) + ' · ' + title,
        ['campaign/trump.webp?v=8','campaign/link.webp?v=2','products/interiors/model-1.webp','collections/solana-materials.webp'][i], 'home-collections']),
    ...[[4,'Картридж Sedal','sedal_cartridge'],[12,'Латунь','brass_eccentric'],[17,'Покрытие PVD','pvd_finish'],
      [22,'Сталь SUS304','sus304_steel'],[27,'Экоалюминий','eco_aluminum']].map(([n,title,file]) =>
      ['homepage-' + n, 'Материалы и технологии', title, file + '_macro.jpg', 'home-technologies']),
    ['homepage-35', 'Партнёрам', 'Иллюстрация блока', 'hero/hero-slide-4.jpg', 'home-partners'],
    ['home-service-support-photo', 'Первый цифровой сервис', 'Анонс на главной', 'campaign/service-support.webp', 'home-service-preview'],
  ],
};

export function fixedPhoto(page, slug, key) {
  const entry = fixed[slug]?.find(row => row[0] === key);
  return page?.photos?.[key] || (entry && 'images/' + entry[3]);
}

export function slideImage(slide) {
  const path = slide.image?.replace(/^\//, '').split('?', 1)[0];
  if ((slide.id === 'slide-2' && path === 'images/hero/hero-slide-2.jpg') || path === 'images/campaign/hero-shower.webp') return 'images/campaign/hero-shower-scene.webp';
  if (slide.id === 'slide-6' && path === 'images/hero/hero-slide-6.jpg') return 'images/campaign/hero-six.webp';
  return slide.image || 'images/hero/hero-slide-1.jpg';
}

// Read the same visible snapshot as AppContent. Ignore legacy blocks on native routes.
export function photoSlots(record, content, categories = []) {
  const page = getPublishedPage(record, true);
  if (!page) return [];
  const { slug } = page;
  const slots = [];
  function native(section, block) {
    function add(key, title, label, src, field = key, slide) {
      const edits = block?.nativeEdits?.[field];
      const variants = ['ru','kz','en'].map(lang => edits?.[lang]?.src || page.photos?.[key] || src);
      for (const url of new Set(variants)) {
        const languages = ['ru','kz','en'].filter((_, i) => variants[i] === url);
        slots.push({ key, title, label, src: url, languages, field, slide, blockId: block?.id });
      }
    }
    if (slug === 'home' && (!section || section === 'home-hero')) {
      const slides = (block?.nativeSlides || content?.homeBlocks?.heroSlider || []).filter(s => s.isVisible !== false && s.id !== 'slide-trump');
      slides.forEach((s,i) => add('slide:' + (s.id || i), 'Слайды', 'Слайд ' + (i+1) + ' · ' + (s.title || s.tagline || 'Обложка'), slideImage(s), 'herocarousel-1:' + i, i));
    }
    for (const [key,title,label,,group] of fixed[slug] || []) {
      if (!section || !group || group === section) add(key,title,label,fixedPhoto(page,slug,key));
    }
    if (slug === 'catalog' && (!section || section === 'catalog-3')) {
      for (const {key,name,src} of categories) if (src) add(key, 'Категории', name, src);
    }
  }
  const builder = ['home','catalog'].includes(slug) && page.useBuilder;
  if (!builder) native();
  if (['service','where-to-buy'].includes(slug) || (['home','catalog'].includes(slug) && !builder)) return slots;
  const blocks = slug === 'company' ? getCompanyBlocks(page.blocks,page.companyPhotos) : page.blocks || [];
  for (const block of blocks) {
    if (block.isVisible === false && !block.protected) continue;
    if (slug === 'partners' && ['blk-part-hero','blk-part-features','blk-part-form'].includes(block.id)) continue;
    if (block.type === 'system_section' || block.type === 'system_page') {
      native(block.section, block);
      continue;
    }
    const section = block.companySection;
    function add(label, src, index, prop = 'imageUrl', impact) {
      if (src) slots.push({ key: [block.id,index,prop].join(':'), blockId: block.id, index, prop, src,
        title: block.title || 'Галерея', label, impact });
    }
    if (section === 'hero') add('Обложка · Toncoin', block.imageUrl && block.imageUrl !== 'images/hero/hero-slide-1.jpg' ? block.imageUrl : 'images/campaign/toncoin.webp');
    if (section === 'range') add('Интерьер ванной', block.rangePhoto || 'images/collections/coll-bathroom.jpg', undefined, 'rangePhoto', 'В блоке и при увеличении');
    if (section === 'geography') add('Баннер Arbitrum', block.mapPhoto || 'images/campaign/arbitrum.webp?v=8', undefined, 'mapPhoto');
    if (!section && block.type === 'image_text') add(block.imagePosition === 'right' ? 'Справа от текста' : 'Слева от текста', block.imageUrl);
    if (!section && block.type === 'factory_film') add('Обложка видео', block.imageUrl);
    block.items?.forEach((item, index) => {
      if (section === 'history') add(item.year + ' · ' + item.title, getCompanyMilestones([item])[0]?.imageUrl, index);
      if (section === 'production' && getVisibleCompanyProcesses([item]).length) {
        add(item.title, item.imageUrl, index, 'imageUrl', 'Миниатюра, описание и увеличенное фото');
        if (item.videoUrl) add(item.title + ' · обложка видео', getCompanyProcessMedia(item).posterUrl || item.imageUrl, index, 'posterUrl');
      }
      if (!section && ['gallery','features'].includes(block.type)) add('Карточка ' + (index+1) + ' · ' + (item.title || 'Фото'), item.imageUrl, index);
    });
  }
  return slots;
}

export const draftKey = slot => JSON.stringify([slot.blockId, slot.key, slot.languages]);

export function editPhoto(record, slot, url, publish) {
  const photoDrafts = { ...record.photoDrafts };
  const id = draftKey(slot);
  if (!publish) {
    if (url && photoDrafts[id] && photoDrafts[id] !== url) throw new Error('В этом месте уже есть черновик.');
    if (url) photoDrafts[id] = url;
    else delete photoDrafts[id];
    return { ...record, photoDrafts };
  }
  if (!url || url === slot.src || !getPublishedPage(record,true)) throw new Error('Выбери другое фото для опубликованной страницы.');
  if (photoDrafts[id] === url) delete photoDrafts[id];
  function apply(page) {
    if (!slot.blockId || (!slot.prop && page.slug !== 'home')) return { ...page, photos: { ...page.photos, [slot.key]: url } };
    if (page.slug === 'company' && !page.blocks.some(b=>b.id === slot.blockId)) {
      const fields = { ...page.companyPhotos?.[slot.blockId] };
      if (slot.index == null) fields[slot.prop] = url;
      else fields.items = { ...fields.items, [slot.index]: { ...fields.items?.[slot.index], [slot.prop]: url } };
      return { ...page, companyPhotos: { ...page.companyPhotos, [slot.blockId]: fields } };
    }
    const blocks = page.blocks;
    return { ...page, blocks: blocks.map(block => {
      if (block.id !== slot.blockId) return block;
      if (!slot.prop) {
        const variants = { ...block.nativeEdits?.[slot.field] };
        for (const lang of slot.languages) variants[lang] = { ...variants[lang], src: url };
        return { ...block, nativeEdits: { ...block.nativeEdits, [slot.field]: variants } };
      }
      if (slot.index == null) return { ...block, [slot.prop]: url };
      return { ...block, items: block.items.map((item,i) => i === slot.index ? { ...item, [slot.prop]: url } : item) };
    }) };
  }
  if (record.status === 'ЧЕРНОВИК') return { ...record, photoDrafts, published: apply(record.published) };
  return { ...apply(record), photoDrafts };
}
