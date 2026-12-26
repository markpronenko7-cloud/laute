import { REGIONS_CONFIG } from '../data/regionsData.js';
import { getRegionalCurrency, getRegionalProductPrice, normalizeCurrency } from './catalogPrice.js';

export const markets = REGIONS_CONFIG.filter(r => r.id !== 'almaty');
export const marketName = id => markets.find(r => r.id === id)?.names.ru || '';
export function regionalProduct(product, region) {
  const patch = product.regionalCatalog?.[region === 'almaty' ? 'kz' : region];
  return patch ? { ...product, ...patch, brandId: patch.brand && patch.brand !== product.brand ? null : product.brandId } : product;
}

const aliases = {
  kz: ['алматы','алма ата','almaty','казахстан','қазақстан','kazakhstan','kz'],
  siberia: ['сибирь','сібір','новосибирск','siberia','novosibirsk'],
  moscow: ['москва','moscow','мск','мәскеу'],
  usa: ['сша','usa','us','united states','америка'],
  uae: ['оаэ','эмираты','дубай','dubai','uae','united arab emirates'],
  china: ['китай','china','қытай','cn']
};
const clean = value => String(value ?? '').trim();
const key = value => clean(value).toLowerCase().replace(/[^\p{L}\d]+/gu,' ').trim();
const detect = value => Object.keys(aliases).filter(id =>
  aliases[id].some(word => (' '+key(value)+' ').includes(' '+word+' ')));

const labels = {
  article:['артикул sku','артикул','sku','article'], region:['регион','город','страна','region','city','country','склад'],
  name:['название товара','наименование товара','название','наименование','name'],
  category:['категория','category'], brand:['бренд','brand'], price:['цена','price','розничная цена'],
  currency:['валюта','currency'], status:['статус товара','статус','status'],
  action:['статус действия','действие'], description:['описание','description'],
  collection:['коллекция','collection'], subcategory:['подкатегория','subcategory']
};

export function readRegionalRows(matrix, filename, sheet) {
  const [header=[], ...body] = matrix;
  const columns = header.map(h => Object.keys(labels).find(field => labels[field].includes(key(h))));
  if (!columns.includes('article')) throw Error('Нужна колонка «Артикул» или SKU.');
  const fields = columns.filter(Boolean);
  if (new Set(fields).size !== fields.length) throw Error('Повторяются колонки. Оставь по одной колонке каждого типа.');
  const regions = new Set([...detect(filename), ...detect(sheet)]);
  const rows = [];
  body.forEach((cells,i) => {
    if (!cells.some(clean)) return;
    const row = { line:i+2 };
    columns.forEach((field,j) => { if (field && clean(cells[j])) row[field]=clean(cells[j]); });
    if (row.region) {
      const ids = detect(row.region);
      if (ids.length !== 1) throw Error('Строка '+row.line+' — непонятный регион «'+row.region+'». Уточни его в файле.');
      regions.add(ids[0]);
    }
    rows.push(row);
  });
  if (!rows.length || rows.length>5000) throw Error('Нужно от 1 до 5000 строк с товарами.');
  if (regions.size>1) throw Error('В названии файла, листа или строках разные регионы. Загрузи отдельный файл для каждого региона.');
  return { rows, detected:[...regions][0] || '' };
}

export function previewRegion(products, rows, region, replace=false) {
  const currency = getRegionalCurrency(region);
  const index = new Map(products.map(p=>[clean(p.article).toUpperCase(),p]));
  const seen = new Set();
  const changes = [];
  function add(article,base,patch) {
    const before = base && regionalProduct(base,region);
    const after = regionalProduct({...base, article, regionalCatalog:{[region]:patch}},region);
    changes.push({ article, version:base?.updatedAt ?? null, patch, before, after });
  }
  for (const row of rows) {
    const article = clean(row.article).toUpperCase();
    const fail = msg => { throw Error('Строка '+row.line+' ('+article+') — '+msg); };
    if (!article || seen.has(article)) fail('пустой или повторный артикул');
    seen.add(article);
    const base=index.get(article);
    const patch={...base?.regionalCatalog?.[region]};
    if (!base && (!row.name || !row.category)) fail('для нового товара нужны название и категория');
    const status=key(row.action || row.status);
    if (status==='общий' && base) { add(article,base,{}); continue; }
    if (['скрыть','скрыт','удалить','hidden'].includes(status)) {
      if (!base) fail('нельзя скрыть неизвестный товар');
      patch.status='СКРЫТ';
    } else if (['активен','показать','active','добавить','обновить'].includes(status)) patch.status='АКТИВЕН';
    else if (status) fail('неизвестный статус');
    else if (!base) patch.status='АКТИВЕН';
    for (const field of ['name','category','brand','collection','subcategory','description']) {
      if (row[field]) patch[field]=row[field];
    }
    if (row.price) {
      const value=row.price.replace(/\s/g,'').replace(',','.');
      if (!/^\d+(\.\d{1,2})?$/.test(value) || Number(value)>1e12) fail('некорректная цена');
      if (row.currency && normalizeCurrency(row.currency)!==currency) fail('для региона нужна валюта '+currency);
      patch.price=Number(value);
      patch.currency=currency;
    }
    if (!status && !row.price && !row.name && !row.category && !row.brand && !row.collection && !row.subcategory && !row.description) fail('нет данных для обновления');
    if (!Object.keys(patch).length) fail('укажи цену, статус или данные товара');
    // Do not turn unchanged values from an exported spreadsheet into permanent overrides.
    if (base) {
      for (const field of Object.keys(patch)) {
        if (field==='price' || field==='currency') continue;
        if (patch[field]===base[field] && !Object.hasOwn(base.regionalCatalog?.[region] || {},field)) delete patch[field];
      }
      if (base.currency===patch.currency && base.price===patch.price && base.regionalCatalog?.[region]?.price===undefined) {
        delete patch.price;
        delete patch.currency;
      }
    }
    add(article,base,patch);
  }
  if (replace) for (const [article,base] of index) {
    if (!seen.has(article) && regionalProduct(base,region).status!=='СКРЫТ')
      add(article,base,{...base.regionalCatalog?.[region],status:'СКРЫТ'});
  }
  return changes;
}

export function exportRegion(products,region) {
  return products.map(base=>{
    const p=regionalProduct(base,region);
    return [marketName(region),p.article,p.name,p.category,p.brand,getRegionalProductPrice(p,region)??'',getRegionalCurrency(region),p.status];
  });
}
