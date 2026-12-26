import React, { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import PriceListMapping, {PhotoChoice} from './PriceListMapping';
import {readBook,workbookTables} from '../utils/priceList';
import {embeddedPhotos,linkPhotos,attachPhotos} from '../utils/priceListPhotos';
import { fetchProducts, saveRegionalCatalog, uploadSingleImage } from '../services/adminApi';
import { markets, marketName, readRegionalRows, previewRegion, exportRegion } from '../utils/regionalCatalog';
import { getRegionalProductPrice, getRegionalCurrency, formatCatalogPrice } from '../utils/catalogPrice';

export default React.forwardRef(function RegionalImport({ demo, refresh, notify },ref) {
  const panel=useRef(null);
  React.useImperativeHandle(ref,()=>({open(source) {
    panel.current?.scrollIntoView({block:'start'});
    load(source);
  }}));
  const input = useRef(null);
  const [file,setFile] = useState(null);
  const [manualRegion,setRegion] = useState('');
  const [replace,setReplace] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [choice,setChoice]=useState({});
  const [withPhotos,setWithPhotos]=useState(false);
  const [skip,setSkip]=useState(false);
  const [progress,setProgress]=useState('');
  function update(patch) {
    setFile(current=>{
      const next={...current,...patch};
      next.autoBrand=/\baloute\b/i.test(next.table.name+' '+next.name)?'ALOUTE':'';
      return next;
    });
    setChoice({});
    setSkip(false);
    setReplace(false);
    setError('');
  }
  const parsed=useMemo(()=>{
    if (!file) return {};
    try {
      const {table}=file;
      const result=readRegionalRows(table.matrix,file.name,table.name,file);
      return {...result,...linkPhotos(result.rows,result.duplicates,file.pictures.get(table.name),table.columns.photo)};
    } catch (err) {return {error:err.message};}
  },[file]);
  const region=parsed.detected || manualRegion;
  const preview=useMemo(()=>{
    if (!parsed.rows || !region) return {};
    const issues=[...parsed.issues];
    const changes=previewRegion(file.products,parsed.rows,region,replace,issues);
    return {changes,issues};
  },[file,parsed,region,replace]);
  const issues=preview.issues || parsed.issues || [];
  const changes = preview.changes;
  const price = p => {
    const value = p && getRegionalProductPrice(p,region);
    return value ? formatCatalogPrice(value,getRegionalCurrency(region)) : '—';
  };
  async function run(task) {
    setError('');
    setBusy(true);
    try { await task(); } catch(err) { setError(err.message); }
    finally { setBusy(false); }
  }
  function load(source) {
    if (!source || busy) return;
    setFile(null);
    setRegion('');
    setReplace(false);
    setWithPhotos(false);
    setSkip(false);
    setChoice({});
    run(async()=>{
      if (!/\.(xlsx?|csv)$/i.test(source.name) || source.size>10*1024*1024) throw Error('Выбери XLSX, XLS или CSV до 10 МБ.');
      const data = await source.arrayBuffer();
      const book=readBook(data,source.name);
      const products=await fetchProducts(true,true);
      const tables=workbookTables(book,products);
      const table=tables[0];
      const known=new Set(products.map(p=>p.article.trim().toUpperCase()));
      let pictures=new Map(), photoError='';
      if (/\.xlsx$/i.test(source.name)) {
        try { pictures=await embeddedPhotos(data); }
        catch { photoError='Не удалось извлечь встроенные фото. Данные товаров доступны.'; }
      }
      const autoBrand=/\baloute\b/i.test(table.name+' '+source.name)?'ALOUTE':'';
      setFile({table,tables,products,known,pictures,photoError,autoBrand,uploaded:new Map(),name:source.name});
    });
  }
  function download(template) {
    run(async()=>{
      const rows = template ? [] : exportRegion(await fetchProducts(true,true),region);
      const sheet = XLSX.utils.aoa_to_sheet([['Регион','Артикул','Название','Категория','Бренд','Цена','Валюта','Статус'],...rows]);
      sheet['!cols']=[24,18,45,28,18,14,12,16].map(wch=>({wch}));
      const book=XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(book,sheet,'Каталог');
      XLSX.writeFile(book,template?'Шаблон каталога.xlsx':'Каталог '+marketName(region)+'.xlsx');
    });
  }
  function publish() {
    if (!window.confirm('Опубликовать изменения для региона «'+marketName(region)+'»? Позиций — '+changes.length+'.'+(replace?' Отсутствующие товары будут скрыты в этом регионе.':''))) return;
    run(async()=>{
      let payload=changes.map(({article,version,patch})=>({article,version,patch}));
      if (withPhotos && parsed.photos.size) {
        try {
          payload=await attachPhotos(payload,parsed.photos,choice,file.uploaded,uploadSingleImage,
            (n,total)=>setProgress('Загрузка фото '+n+' из '+total));
        } finally { setProgress(''); }
      }
      await saveRegionalCatalog(region,payload);
      setFile(null);
      setReplace(false);
      await refresh();
      notify('Каталог обновлён — '+marketName(region)+', позиций '+changes.length);
    });
  }
  return <section ref={panel} className="excel-action-card regional-import" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();load(e.dataTransfer.files[0]);}}>
    <h3>Каталог по регионам</h3>
    <p>Перетащи XLSX, XLS или CSV сюда. Шаблон не обязателен. Найдём лист с товарами, столбцы и начало данных. Проверь распознавание перед публикацией.</p>
    <div className="regional-actions">
      <input hidden ref={input} type="file" accept=".xlsx,.xls,.csv" onChange={e=>{load(e.target.files[0]);e.target.value='';}} />
      <button className="admin-btn admin-btn-primary" disabled={busy} onClick={()=>input.current.click()}>{busy?progress || 'Обработка…':'Загрузить каталог региона'}</button>
      <select aria-label="Регион каталога" className="admin-input" value={region} disabled={busy || !!parsed.detected} onChange={e=>{setRegion(e.target.value);setReplace(false);setSkip(false);}}>
        <option value="">Выбери регион</option>
        {markets.filter(r=>!parsed.candidates?.length || parsed.candidates.includes(r.id)).map(r=><option key={r.id} value={r.id}>{r.names.ru} · {getRegionalCurrency(r.id)}</option>)}
      </select>
      <button className="admin-btn admin-btn-outline" disabled={busy} onClick={()=>download(true)}>Скачать шаблон</button>
      <button className="admin-btn admin-btn-outline" disabled={!region || busy} onClick={()=>download(false)}>Скачать каталог региона</button>
    </div>
    <p>Для смены цены хватит артикула и цены. Для нового товара нужны название и категория. Чтобы показать скрытый товар, укажи «АКТИВЕН». Статус «СКРЫТ» убирает товар только здесь, «АКТИВЕН» показывает, «ОБЩИЙ» возвращает настройки общего каталога. Пустая цена сохраняет прежнюю, 0 означает «по запросу».</p>
    {file && <div className="regional-actions"><strong>{file.name} · {parsed.detected?'Распознан регион — '+marketName(region):parsed.candidates?.length>1?'Найдено несколько регионов. Выбери один выше — '+parsed.candidates.map(marketName).join(' / '):'Выбери регион вручную'}</strong>
      <button className="admin-btn admin-btn-outline" disabled={busy} onClick={()=>{setFile(null);setError('');setReplace(false);}}>Отменить</button>
    </div>}
    {file && <fieldset disabled={busy} style={{padding:0,border:0,minWidth:0}}>
      <PriceListMapping file={file} update={update} invalid={!!parsed.error}/>
      {parsed.rows && <>
        <p>Распознано товаров — {parsed.rows.length}. Категория по названию или описанию — {parsed.inferred.size}. {parsed.duplicates.length>0 && 'Объединены одинаковые строки — '+parsed.duplicates.map(d=>d.article+' ('+d.first+', '+d.line+')').join(', ')+'.'}</p>
        {parsed.photos.size>0 && <label><input type="checkbox" checked={withPhotos} onChange={e=>setWithPhotos(e.target.checked)}/> Загрузить фото для региона ({parsed.photos.size}). Если фото два, нажми на нужное в таблице.</label>}
        {parsed.unsupported.length>0 && <p>Пропущены фото — {parsed.unsupported.join(', ')}</p>}
        {file.photoError && <p>{file.photoError}</p>}
        <p>Остатки меняются отдельно в разделе «Остатки складов».</p>
      </>}
    </fieldset>}
    {(error || parsed.error) && <strong role="alert" style={{color:'#b42318'}}>{error || parsed.error}</strong>}
    {issues.length>0 && <div role="alert">
      <strong>Нужно проверить строк — {issues.length}</strong>
      <div style={{maxHeight:130,overflow:'auto'}}>{issues.map((message,i)=><p key={i}>{message}</p>)}</div>
      {!!changes?.length && <label><input type="checkbox" disabled={busy} checked={skip} onChange={e=>setSkip(e.target.checked)}/> Пропустить эти строки и сохранить только проверенные</label>}
    </div>}
    {!!changes?.length && <>
      <label><input type="checkbox" checked={replace && !issues.length} disabled={busy || !!issues.length} onChange={e=>setReplace(e.target.checked)}/> Скрыть в этом регионе все товары, которых нет в файле</label>
      <strong>Всего строк — {changes.length} · Новых — {changes.filter(c=>!c.before).length} · Будет скрыто — {changes.filter(c=>c.after.status==='СКРЫТ' && c.before?.status!=='СКРЫТ').length}</strong>
      <div style={{overflow:'auto',maxHeight:340}}>
        <table className="admin-table"><thead><tr>{['Артикул','Фото','Название','Категория','Бренд','Было','Станет','Статус'].map(h=><th key={h}>{h}</th>)}</tr></thead>
          <tbody>{changes.map(({article,before,after})=><tr key={article}><td>{article}</td><td><PhotoChoice options={parsed.photos.get(article)} selected={choice[article]} onSelect={line=>setChoice({...choice,[article]:line})}/></td><td>{after.name}</td><td>{after.category}</td><td>{after.brand || 'LAUTE'}</td><td>{before?price(before):'Новый'}</td><td>{price(after)}</td><td>{after.status}</td></tr>)}</tbody>
        </table>
      </div>
      <button className="admin-btn admin-btn-primary" disabled={busy || demo || (!!issues.length && !skip)} onClick={publish}>Опубликовать · {marketName(region)}</button>
    </>}
  </section>;
});
