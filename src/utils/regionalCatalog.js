import { categoryFromText, clean, columnField, inspectTable, key } from './priceList.js';
import { REGIONS_CONFIG } from '../data/regionsData.js';
import { getRegionalCurrency, getRegionalProductPrice, normalizeCurrency } from './catalogPrice.js';

export const markets = REGIONS_CONFIG.filter(r => r.id !== 'almaty');
export const marketName = id => markets.find(r => r.id === id)?.names.ru || '';
export function regionalProduct(product, region) {
  const patch = product.regionalCatalog?.[region === 'almaty' ? 'kz' : region];
  return patch ? { ...product, ...patch, imageSlotsExplicit:patch.photo1?true:product.imageSlotsExplicit, brandId: patch.brand && patch.brand !== product.brand ? null : product.brandId } : product;
}

const aliases = {
  kz: ['алматы','алма ата','almaty','казахстан','қазақстан','kazakhstan','kz'],
  siberia: ['сибирь','сібір','новосибирск','siberia','novosibirsk','нск'],
  moscow: ['москва','moscow','мск','мәскеу'],
  usa: ['сша','usa','us','united states','америка'],
  uae: ['оаэ','эмираты','дубай','dubai','uae','united arab emirates'],
  china: ['китай','china','қытай','cn']
};
const detect = value => Object.keys(aliases).filter(id =>
  aliases[id].some(word => (' '+key(value)+' ').includes(' '+word+' ')));

export function readRegionalRows(matrix, filename, sheet, options={}) {
  const {start,columns,labels,ambiguous=[]}=options.table || inspectTable(matrix);
  if (columns.article==null) throw Error('Выбери столбец с артикулами в настройках таблицы.');
  if (ambiguous.includes('price') && columns.price==null) throw Error('Найдено несколько цен. Выбери нужный столбец.');
  const hints = new Set([...detect(filename), ...detect(sheet)]);
  const regions = new Set();
  const rows = [], duplicates=[], issues=[];
  const bySku=new Map();
  const brand=options.brand ?? (/\baloute\b/i.test(sheet+' '+filename)?'ALOUTE':'');
  const known=options.known || new Set();
  const inferred=new Set();
  const headerCurrency=clean(labels[columns.price]).match(/(?:RUB|KZT|USD|AED|CNY|₽|₸|\$)/i)?.[0];
  for (let i=start;i<matrix.length;i++) {
    const cells=matrix[i];
    if (!cells?.some(clean)) continue;
    const row={line:i+1};
    for (const [field,j] of Object.entries(columns)) {
      if (j==null || !clean(cells[j]) || field==='photo' || field==='quantity') continue;
      row[field]=clean(cells[j]);
    }
    if (!row.article && !row.name && !row.price) continue;
    if (/^(итого|всего|подытог|total)(?:\s|:|$)/i.test(row.article || row.name)) continue;
    if (columnField(row.article)==='article' && (columnField(row.name)==='name' || columnField(row.price)==='price')) continue;
    if (!row.article) { issues.push('Строка '+row.line+' — нет артикула'); continue; }
    if (row.region) {
      const ids=detect(row.region);
      if (ids.length!==1) throw Error('Строка '+row.line+' — непонятный регион «'+row.region+'». Проверь колонку региона.');
      regions.add(ids[0]);
    }
    const sku=row.article.toUpperCase();
    if (!row.brand && brand) row.brand=brand;
    if (!row.category && !known.has(sku) && row.name) {
      row.category=categoryFromText(row.name,row.description) || options.category;
      if (row.category) inferred.add(sku);
    }
    if (row.price) {
      const unit=row.price.match(/(₽|₸|\$|руб\.?|тг\.?|RUB|KZT|USD|AED|CNY)$/i)?.[0];
      if (unit) row.price=row.price.slice(0,-unit.length).trim();
      const code=unit || headerCurrency;
      if (code && !row.currency) row.currency=/^руб/i.test(code)?'RUB':/^тг/i.test(code)?'KZT':code;
      if (typeof cells[columns.price]==='number') row.price=String(Math.round((cells[columns.price]+Number.EPSILON)*100)/100);
    }
    const previous=bySku.get(sku);
    if (previous) {
      if (Object.keys({...previous,...row}).every(k=>k==='line'||previous[k]===row[k])) {
        duplicates.push({article:sku,first:previous.line,line:row.line});
        continue;
      }
      throw Error('У артикула '+sku+' разные данные в строках '+previous.line+' и '+row.line+'. Проверь эти строки.');
    }
    bySku.set(sku,row);
    rows.push(row);
  }
  if (!rows.length || rows.length>5000) throw Error('Проверь начало таблицы и столбец артикула. Нужно от 1 до 5000 товаров.');
  if (regions.size>1 || (regions.size && hints.size && !hints.has([...regions][0]))) throw Error('В таблице и названии файла разные регионы. Проверь выбранный лист и колонку региона.');
  const candidates=regions.size? [...regions]:[...hints];
  return {rows, detected:candidates.length===1?candidates[0]:'',candidates,duplicates,issues,inferred};
}

export function previewRegion(products, rows, region, replace=false, issues=null) {
  const currency = getRegionalCurrency(region);
  const index = new Map(products.map(p=>[clean(p.article).toUpperCase(),p]));
  const seen = new Set();
  const changes = [];
  function add(article,base,patch) {
    const before = base && regionalProduct(base,region);
    const after = regionalProduct({...base, article, regionalCatalog:{[region]:patch}},region);
    changes.push({ article, version:base?.updatedAt ?? null, patch, before, after });
  }
  function processRow(row) {
    const article = clean(row.article).toUpperCase();
    const fail = msg => { throw Error('Строка '+row.line+' ('+article+') — '+msg); };
    if (!article || seen.has(article)) fail('пустой или повторный артикул');
    seen.add(article);
    const base=index.get(article);
    const patch={...base?.regionalCatalog?.[region]};
    if (!base && (!row.name || !row.category)) fail('для нового товара нужны название и категория');
    const status=key(row.action || row.status);
    if (status==='общий' && base) { add(article,base,{}); return; }
    if (['скрыть','скрыт','удалить','hidden'].includes(status)) {
      if (!base) fail('нельзя скрыть неизвестный товар');
      patch.status='СКРЫТ';
    } else if (['активен','показать','active','добавить','обновить'].includes(status)) patch.status='АКТИВЕН';
    else if (status) fail('неизвестный статус');
    else if (!base || (base.status==='СКРЫТ' && !base.regionalCatalog?.[region] && row.name && row.price &&
      Object.values(base.regionalCatalog || {}).some(p=>p.status==='АКТИВЕН'))) patch.status='АКТИВЕН';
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
  for (const row of rows) {
    try { processRow(row); }
    catch (error) {
      if (!issues) throw error;
      issues.push(error.message);
    }
  }
  if (replace && !issues?.length) for (const [article,base] of index) {
    if (!seen.has(article) && regionalProduct(base,region).status!=='СКРЫТ')
      add(article,base,{...base.regionalCatalog?.[region],status:'СКРЫТ'});
  }
  return changes;
}

export function publicationPreview(products, parsed, target, replace = false) {
  const regions=target==='both'?['siberia','moscow']:[target];
  const issues=[...parsed.issues];
  const batches={};
  for (const id of regions) {
    const errors=[];
    batches[id]=previewRegion(products,parsed.rows,id,replace,errors);
    issues.push(...errors);
  }
  // With incomplete data never implicitly hide other articles, in either region.
  if (issues.length && replace) return publicationPreview(products,parsed,target,false);
  const hidden=new Set(), added=new Set(), articles=new Set();
  for (const list of Object.values(batches)) {
    for (const {article,before,after} of list) {
      articles.add(article);
      if (!before) added.add(article);
      if (before?.status!=='СКРЫТ' && after.status==='СКРЫТ') hidden.add(article);
    }
  }
  return {batches,issues:[...new Set(issues)],count:articles.size,added:added.size,hidden:hidden.size};
}

export function checkPublished(products,batches) {
  if (!Array.isArray(products)) return false;
  const bySku=new Map(products.map(p=>[clean(p.article).toUpperCase(),p]));
  return Object.entries(batches).every(([id,rows])=>rows.every(({article,patch})=>{
    const product=bySku.get(article);
    if (!product) return false;
    const saved=product.regionalCatalog?.[id] || {};
    return Object.keys(saved).length===Object.keys(patch).length &&
      Object.entries(patch).every(([field,value])=>saved[field]===value);
  }));
}

export function exportRegion(products,region) {
  return products.map(base=>{
    const p=regionalProduct(base,region);
    return [marketName(region),p.article,p.name,p.category,p.brand,getRegionalProductPrice(p,region)??'',getRegionalCurrency(region),p.status];
  });
}
