import * as XLSX from 'xlsx';

export const fieldNames = {
  article:'Артикул', name:'Название', price:'Цена', category:'Категория', brand:'Бренд',
  description:'Описание', region:'Регион', currency:'Валюта', status:'Статус', action:'Действие',
  collection:'Коллекция', subcategory:'Подкатегория', photo:'Фото'
};
export const clean = value => String(value ?? '').trim();
export const key = value => clean(value).normalize('NFKC').toLowerCase().replace(/ё/g,'е')
  .replace(/[^\p{L}\d]+/gu,' ').trim();

const patterns = {
  article:/^(?:арт(?: икул)?|артикул|sku|article|vendor code|item (?:code|no)|part (?:number|no)|код (?:товара|номенклатуры|изделия|позиции)|номенклатура артикул|модель)(?: |$)|^код$|(?:^| )артикул$/,
  name:/^(?:название|наименование|номенклатура|товар|продукция|модель товара|name|product name|item name)(?: товара| номенклатуры| позиции| изделия| продукции| полное| полн)?$/,
  category:/^(?:категория|группа|товарная группа|раздел|category)(?: товара| номенклатуры| товаров)?$/,
  brand:/^(?:бренд|марка|производитель|торговая марка|brand|тм)$/,
  price:/^(?:ррц|rrp|мрц|цена|розничная цена|розница|цена розничная|стоимость|прайс|price|retail price|ваша цена|оптовая цена|рекомендованная розничная цена)(?: |$)/,
  description:/^(?:описание|description|характеристики)(?: товара)?$/,
  currency:/^(?:валюта|currency)$/, region:/^(?:регион|город|страна|region|city|country|склад)$/,
  status:/^(?:статус товара|статус|status)$/, action:/^(?:статус действия|действие|action)$/,
  collection:/^(?:коллекция|серия|collection)$/, subcategory:/^(?:подкатегория|subcategory)$/,
  photo:/^(?:фото|фотография|photo|изображение|картинка)(?: товара)?$/,
  quantity:/^(?:количество|кол во|кол|остаток|остатки|свободный остаток|наличие|qty|stock)(?: |$)/
};
export function columnField(label) {
  const text=key(label);
  if (!text || text.length>80) return '';
  return Object.keys(patterns).find(f=>patterns[f].test(text)) || '';
}

export function readBook(data,name) {
  if (!/\.csv$/i.test(name)) return XLSX.read(data,{type:'array',cellFormula:false});
  let text;
  try { text=new TextDecoder('utf-8',{fatal:true}).decode(data); }
  catch { text=new TextDecoder('windows-1251').decode(data); }
  return XLSX.read(text,{type:'string',raw:true});
}

function priority(field,label) {
  const text=key(label);
  if (field==='article') return /артикул|^sku|^article/.test(text)?3:/^арт/.test(text)?2:1;
  if (field==='price') return /^(ррц|rrp|рекомендованная)/.test(text)?3:/ваша|оптов|скидк|закуп/.test(text)?1:2;
  return 1;
}

// Keep original row numbers, including blank lines and merged title blocks.
export function inspectTable(matrix, known=new Set(), stock=false, forcedStart) {
  let header=-1, score=0, matched=-1, firstMatch=-1;
  const hits=new Map();
  matrix.slice(0,300).forEach((row,i)=>{
    const fields=new Set();
    row.forEach((value,j)=>{
      const field=columnField(value);
      if (field) fields.add(field);
      if (known.has(clean(value).toUpperCase())) {
        if (firstMatch<0) firstMatch=i;
        hits.set(j,(hits.get(j)||0)+1);
        if ((hits.get(j)||0)>(hits.get(matched)||0)) matched=j;
      }
    });
    const rank=(fields.has('article')?12:0)+(fields.has('name')?4:0)+(fields.has('price')?5:0)
      +(stock && fields.has('quantity')?9:0)+Math.min(5,fields.size);
    if (rank>score && (fields.has('article') || fields.size>=2)) { header=i;score=rank; }
  });
  const start=forcedStart ?? (header>=0 ? header+1 : Math.max(0,firstMatch));
  const labels=matrix[start-1] || [];
  const width=matrix.slice(Math.max(0,start-1),start+20).reduce((max,r)=>Math.max(max,r.length),0);
  const columns={}, ambiguous=[];
  const candidates={};
  labels.forEach((h,j)=>{
    const f=columnField(h);
    if (f) (candidates[f]??=[]).push(j);
  });
  for (const [field,list] of Object.entries(candidates)) {
    const best=Math.max(...list.map(j=>priority(field,labels[j])));
    const top=list.filter(j=>priority(field,labels[j])===best);
    if (top.length===1) columns[field]=top[0];
    else if (['article','price'].includes(field)) ambiguous.push(field);
  }
  if (matched>=0 && (!candidates.article || candidates.article.includes(matched)) && !Object.values(columns).includes(matched)) {
    columns.article=matched;
  }
  if (header<0 && width===2 && matched>=0 && !stock && matrix.slice(start,start+8).every(r=>!r.length || /^\d+([.,]\d+)?$/.test(clean(r[1-matched])))) {
    columns.price=1-matched;
  }
  return {matrix,start,labels,width,columns,ambiguous,score:score+Math.min(5,hits.get(matched)||0)};
}

export function workbookTables(book,products=[],stock=false) {
  const known=new Set(products.map(p=>clean(p.article).toUpperCase()).filter(Boolean));
  const tables=[];
  book.SheetNames.forEach((name,i)=>{
    const sheet=book.Sheets[name];
    if (!sheet?.['!ref'] || book.Workbook?.Sheets?.[i]?.Hidden) return;
    const range=XLSX.utils.decode_range(sheet['!ref']);
    if ((range.e.r+1)*(range.e.c+1)>3000000) return;
    range.s={r:0,c:0};
    const matrix=XLSX.utils.sheet_to_json(sheet,{header:1,range,raw:true});
    const table=inspectTable(matrix,known,stock);
    const bonus=/^(товары|каталог|products|каталог laute)$/i.test(name)?6:0;
    tables.push({...table,name,score:table.score+bonus});
  });
  if (!tables.length) throw Error('Нет доступных листов. Проверь, что таблица видима и не содержит миллионы пустых ячеек.');
  return tables.sort((a,b)=>b.score-a.score);
}

export function categoryFromText(name,description) {
  const classify=text=>{
    if (/гигиен|биде/i.test(text)) return 'Биде и гигиенический душ';
    if (/душев.{0,6}(стойк|систем|гарнитур)/i.test(text)) return 'Душевые системы и гарнитуры';
    if (/кух.*ванн|ванн.*кух/i.test(text)) return 'Универсальные смесители (ванна/раковина)';
    if (/мойк/i.test(text) && !/смесит/i.test(text)) return 'Кухонные мойки';
    if (/кух/i.test(text)) return 'Кухонные смесители';
    if (/раков[иы]н|умывальник/i.test(text)) return 'Смесители для раковины';
    if (/ванн/i.test(text)) return 'Смесители для ванны';
    if (/душ/i.test(text)) return 'Смесители для душа';
    return '';
  };
  return classify(name || '') || classify(description?.match(/назначение\s*:\s*([^\r\n]+)/i)?.[1] || '');
}
