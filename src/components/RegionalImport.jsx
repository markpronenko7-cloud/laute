import React, { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { fetchProducts, saveRegionalCatalog } from '../services/adminApi';
import { markets, marketName, readRegionalRows, previewRegion, exportRegion } from '../utils/regionalCatalog';
import { getRegionalProductPrice, getRegionalCurrency, formatCatalogPrice } from '../utils/catalogPrice';

export default function RegionalImport({ demo, refresh, notify }) {
  const input = useRef(null);
  const [file,setFile] = useState(null);
  const [region,setRegion] = useState('');
  const [replace,setReplace] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const preview = useMemo(()=>{
    if (!region || !file) return {};
    try { return { changes:previewRegion(file.products,file.rows,region,replace) }; }
    catch (err) { return { error:err.message }; }
  },[file,region,replace]);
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
    setReplace(false);
    run(async()=>{
      if (!/\.(xlsx?|csv)$/i.test(source.name) || source.size>10*1024*1024) throw Error('Выбери XLSX, XLS или CSV до 10 МБ.');
      const data = await source.arrayBuffer();
      const csv = /\.csv$/i.test(source.name);
      const book = XLSX.read(csv ? new TextDecoder().decode(data) : data,{type:csv?'string':'array',raw:true,sheets:0,sheetRows:5002});
      const sheet = book.SheetNames[0];
      const parsed = readRegionalRows(XLSX.utils.sheet_to_json(book.Sheets[sheet],{header:1,raw:true,defval:''}),source.name,sheet);
      const products = await fetchProducts(true,true);
      setRegion(parsed.detected);
      setFile({...parsed,products,name:source.name});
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
      await saveRegionalCatalog(region,changes.map(({article,version,patch})=>({article,version,patch})));
      setFile(null);
      setReplace(false);
      await refresh();
      notify('Каталог обновлён — '+marketName(region)+', позиций '+changes.length);
    });
  }
  return <section className="excel-action-card regional-import" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();load(e.dataTransfer.files[0]);}}>
    <h3>Каталог по регионам</h3>
    <p>Перетащи XLSX, XLS или CSV сюда. Читаем первый лист. Укажи регион в имени файла или колонке «Регион». Алматы относится к Казахстану.</p>
    <div className="regional-actions">
      <input hidden ref={input} type="file" accept=".xlsx,.xls,.csv" onChange={e=>{load(e.target.files[0]);e.target.value='';}} />
      <button className="admin-btn admin-btn-primary" disabled={busy} onClick={()=>input.current.click()}>{busy?'Обработка…':'Загрузить каталог региона'}</button>
      <select aria-label="Регион каталога" className="admin-input" value={region} disabled={busy || !!file?.detected} onChange={e=>setRegion(e.target.value)}>
        <option value="">Выбери регион</option>
        {markets.map(r=><option key={r.id} value={r.id}>{r.names.ru} · {getRegionalCurrency(r.id)}</option>)}
      </select>
      <button className="admin-btn admin-btn-outline" disabled={busy} onClick={()=>download(true)}>Скачать шаблон</button>
      <button className="admin-btn admin-btn-outline" disabled={!region || busy} onClick={()=>download(false)}>Скачать каталог региона</button>
    </div>
    <p>Для смены цены хватит артикула и цены. Для нового товара нужны название и категория. Чтобы показать скрытый товар, укажи «АКТИВЕН». Статус «СКРЫТ» убирает товар только здесь, «АКТИВЕН» показывает, «ОБЩИЙ» возвращает настройки общего каталога. Пустая цена сохраняет прежнюю, 0 означает «по запросу».</p>
    {file && <div className="regional-actions"><strong>{file.name} · {file.detected?'Распознан регион — '+marketName(region):'Выбери регион вручную'}</strong>
      <button className="admin-btn admin-btn-outline" disabled={busy} onClick={()=>{setFile(null);setError('');setReplace(false);}}>Отменить</button>
    </div>}
    {(error || preview.error) && <strong role="alert" style={{color:'#b42318'}}>{error || preview.error}</strong>}
    {changes && <>
      <label><input type="checkbox" checked={replace} disabled={busy} onChange={e=>setReplace(e.target.checked)}/> Скрыть в этом регионе все товары, которых нет в файле</label>
      <strong>Всего строк — {changes.length} · Новых — {changes.filter(c=>!c.before).length} · Будет скрыто — {changes.filter(c=>c.after.status==='СКРЫТ' && c.before?.status!=='СКРЫТ').length}</strong>
      <div style={{overflow:'auto',maxHeight:340}}>
        <table className="admin-table"><thead><tr>{['Артикул','Название','Категория','Бренд','Было','Станет','Статус'].map(h=><th key={h}>{h}</th>)}</tr></thead>
          <tbody>{changes.map(({article,before,after})=><tr key={article}><td>{article}</td><td>{after.name}</td><td>{after.category}</td><td>{after.brand || 'LAUTE'}</td><td>{before?price(before):'Новый'}</td><td>{price(after)}</td><td>{after.status}</td></tr>)}</tbody>
        </table>
      </div>
      <button className="admin-btn admin-btn-primary" disabled={busy || demo} onClick={publish}>Опубликовать · {marketName(region)}</button>
    </>}
  </section>;
}
