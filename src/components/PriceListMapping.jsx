import React, {useEffect,useState} from 'react';
import {utils} from 'xlsx';
import {fieldNames,inspectTable} from '../utils/priceList';
import {CATEGORY_NAMES} from '../data/catalogData';

export function PhotoChoice({options,selected,onSelect}) {
  const [urls,setUrls]=useState([]);
  useEffect(()=>{
    const links=(options || []).map(p=>URL.createObjectURL(p.file));
    setUrls(links);
    return ()=>links.forEach(url=>URL.revokeObjectURL(url));
  },[options]);
  if (!options?.length) return '—';
  return <div style={{display:'flex',gap:4}}>{options.map((p,i)=>
    <button key={i} type="button" aria-pressed={(selected ?? options[0].line)===p.line} title={'Фото из строки '+p.line} onClick={()=>onSelect(p.line)}
      style={{background:'white',padding:2,borderRadius:6,border:options.length>1 && (selected ?? options[0].line)===p.line?'2px solid #1972cd':'2px solid transparent'}}>
      <img width="46" height="46" style={{objectFit:'contain'}} src={urls[i]} loading="lazy" alt={'Строка '+p.line}/>
    </button>)}</div>;
}

export default function PriceListMapping({file,update,invalid}) {
  const {table,tables,known}=file;
  const {start,matrix,columns,labels,width}=table;
  const example=matrix.slice(start,start+15).find(r=>r.some(v=>v!=null && v!=='')) || [];
  const options=Array.from({length:width},(_,j)=>{
    const text=[labels[j],example[j]].filter(v=>v!=null && v!=='').map(v=>typeof v==='number'?v.toLocaleString('ru-RU',{maximumFractionDigits:2}):String(v).slice(0,40)).join(' · ');
    return <option key={j} value={j}>{utils.encode_col(j)} — {text || 'пусто'}</option>;
  });
  function setColumn(field,value) {
    const next={...columns};
    if (value==='') delete next[field];
    else {
      for (const k of Object.keys(next)) if (next[k]===Number(value)) delete next[k];
      next[field]=Number(value);
    }
    update({table:{...table,columns:next}});
  }
  return <fieldset className="price-mapping">
    <legend>Столбцы файла</legend>
    <div className="price-fields">
      <label>Лист<select value={table.name} onChange={e=>update({table:tables.find(t=>t.name===e.target.value),brand:undefined,category:''})}>
        {tables.map(t=><option key={t.name}>{t.name}</option>)}
      </select></label>
      <label>Первая строка товаров<input type="number" min={1} max={matrix.length} key={table.name} defaultValue={start+1}
        onChange={e=>{const n=Number(e.target.value);if(Number.isInteger(n) && n>0 && n<=matrix.length) update({table:{...table,...inspectTable(matrix,known,false,n-1)}});}}/></label>
      {['article','price','name','category','brand','photo'].map(field=><label key={field}>{fieldNames[field]}
        <select value={columns[field]??''} onChange={e=>setColumn(field,e.target.value)}>
          <option value="">{field==='article'?'Выбери столбец':'Не брать из файла'}</option>{options}
        </select></label>)}
    </div>
    {labels[columns.price] && <p>На сайте будет цена из колонки «{String(labels[columns.price])}». Денежные значения округляются до сотых.</p>}
    <details open={invalid || undefined}>
      <summary>Остальные столбцы и значения по умолчанию</summary>
      <div className="price-fields">
        {Object.keys(fieldNames).slice(5,-1).map(field=><label key={field}>{fieldNames[field]}
          <select value={columns[field]??''} onChange={e=>setColumn(field,e.target.value)}><option value="">Не брать из файла</option>{options}</select>
        </label>)}
        <label>Бренд для пустых ячеек<input value={file.brand??file.autoBrand} onChange={e=>update({brand:e.target.value})}/></label>
        <label>Если категория не определена<select value={file.category || ''} onChange={e=>update({category:e.target.value})}>
          <option value="">Оставить на проверку</option>{CATEGORY_NAMES.map(c=><option key={c}>{c}</option>)}
        </select></label>
      </div>
    </details>
  </fieldset>;
}
