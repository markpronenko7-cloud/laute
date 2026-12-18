import { getStudioProductPhoto } from '../data/studioProductPhotos';
import { classifyProductImages } from './imageHelper';

const featured = {
  'Кухонные смесители': 'BTC103SGQ',
  'Смесители для раковины': 'LEO101Q',
  'Смесители для ванны': 'LEO123Q',
  'Душевые системы и гарнитуры': 'LEO194H'
};

export const normalizeCategory = value => String(value || '').trim().replace(/\s+/g,' ');

export function categoryPhotos(products, settings, pagePhoto) {
  const groups = new Map();
  for (const product of products) {
    const name = normalizeCategory(product.category);
    if (!name || product.status === 'СКРЫТ' || settings.some(c=>c.name === product.category && c.isVisible === false)) continue;
    if (!groups.has(name)) groups.set(name,[]);
    groups.get(name).push(product);
  }
  return Array.from(groups, ([name, items])=>{
    const saved = settings.find(c=>c.name === name);
    const source = items.find(p=>p.article === featured[name] && p.photo1) || items.find(p=>p.photo1);
    const base = import.meta.env.BASE_URL;
    const fallback = source && (getStudioProductPhoto(source,base) || classifyProductImages(source,base).mainPhoto);
    const image = name === 'Бюджетные душевые кабины' && fallback ? fallback : saved?.image || fallback;
    const key = 'category:' + name;
    return { name, items, key, src:pagePhoto(key, image), order:saved?.order ?? 999 };
  }).sort((a,b)=>a.order-b.order);
}
