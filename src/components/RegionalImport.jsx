import React, { useMemo, useRef, useState } from 'react';
import { Check, CircleAlert, CircleCheck, FileSpreadsheet, LoaderCircle, Upload } from 'lucide-react';
import './regional-import.css';
import * as XLSX from 'xlsx';
import PriceListMapping, {PhotoChoice} from './PriceListMapping';
import {readBook,workbookTables} from '../utils/priceList';
import {embeddedPhotos,linkPhotos,attachPhotos} from '../utils/priceListPhotos';
import { fetchProducts, saveRegionalCatalog, uploadSingleImage } from '../services/adminApi';
import { markets, marketName, readRegionalRows, publicationPreview, checkPublished, exportRegion } from '../utils/regionalCatalog';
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
    setRegion('');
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
  const [confirming,setConfirming]=useState(false);
  const [receipt,setReceipt]=useState(null);
  const [view,setView]=useState('');
  const [advanced,setAdvanced]=useState(false);
  const russianPair=parsed.candidates?.length===2 && ['siberia','moscow'].every(id=>parsed.candidates.includes(id));
  const region=parsed.detected || manualRegion || (russianPair?'both':'');
  const targets=markets.filter(r=>!parsed.candidates?.length || parsed.candidates.includes(r.id));
  const destination=region==='both'?'Сибирь и Москва':marketName(region);
  const preview=useMemo(()=>parsed.rows && region
    ? publicationPreview(file.products,parsed,region,replace) : null,[file,parsed,region,replace]);
  const issues=preview?.issues || parsed.issues || [];
  const visibleRegion=region==='both'?(view || 'siberia'):region;
  const changes=preview?.batches[visibleRegion] || [];
  const photoCount=useMemo(()=>{
    if (!preview) return 0;
    return new Set(Object.values(preview.batches).flat().filter(c=>parsed.photos.has(c.article) && c.after.status!=='СКРЫТ').map(c=>c.article)).size;
  },[parsed,preview]);
  const blocked=demo?'В демонстрационном режиме публикация недоступна.'
    : parsed.error?'Исправь настройки файла ниже.'
    : !region?'Выбери регион для публикации.'
    : !preview?.count?'Нет товаров для публикации. Проверь ошибки ниже.'
    : issues.length && !skip?'Реши, пропустить ли строки с ошибками.':'';
  const price = p => {
    const value = p && getRegionalProductPrice(p,visibleRegion);
    return value ? formatCatalogPrice(value,getRegionalCurrency(visibleRegion)) : 'По запросу';
  };
  function chooseRegion(value) {
    setRegion(value);
    setReplace(false);
    setSkip(false);
    setView('');
    setError('');
  }
  function focusPanel() {
    requestAnimationFrame(()=>panel.current?.scrollIntoView({block:'start'}));
  }
  async function run(task) {
    setError('');
    setBusy(true);
    try { await task(); } catch(err) { setError(err.message); }
    finally { setBusy(false);setProgress(''); }
  }
  function load(source) {
    if (!source || busy) return;
    setFile(null);
    setRegion('');
    setReplace(false);
    setWithPhotos(true);
    setReceipt(null);
    setAdvanced(false);
    setView('');
    focusPanel();
    setSkip(false);
    setChoice({});
    run(async()=>{
      if (!/\.(xlsx?|csv)$/i.test(source.name) || source.size>10*1024*1024) throw Error('Выбери XLSX, XLS или CSV до 10 МБ.');
      setProgress('Ищем товары и проверяем цены…');
      const data = await source.arrayBuffer();
      const book=readBook(data,source.name);
      const products=await fetchProducts(true,true);
      const tables=workbookTables(book,products);
      const table=tables[0];
      const known=new Set(products.map(p=>p.article.trim().toUpperCase()));
      let pictures=new Map(), photoError='';
      if (/\.xlsx$/i.test(source.name)) {
        setProgress('Сопоставляем фотографии с артикулами…');
        try { pictures=await embeddedPhotos(data); }
        catch { photoError='Не удалось извлечь встроенные фото. Данные товаров доступны.'; }
      }
      const autoBrand=/\baloute\b/i.test(table.name+' '+source.name)?'ALOUTE':'';
      focusPanel();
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
  async function verify(saved) {
    setProgress('Сверяем сохранённые товары с каталогом…');
    for (let attempt=0;attempt<2;attempt++) {
      const current=await refresh().catch(()=>null);
      if (checkPublished(current,saved.batches)) {
        setReceipt({...saved,verified:true});
        notify('Публикация проверена. '+saved.destination+' · '+saved.count+' позиций');
        return;
      }
    }
    setReceipt({...saved,verified:false});
  }
  function publish() {
    if (busy || blocked || !confirming) return;
    setConfirming(false);
    focusPanel();
    run(async()=>{
      setProgress('Проверяем актуальность каталога…');
      const live=await fetchProducts(true,true);
      const current=publicationPreview(live,parsed,region,replace);
      if (JSON.stringify(current)!==JSON.stringify(preview)) throw Error('Каталог изменился после загрузки. Выбери файл ещё раз, чтобы увидеть свежие данные.');
      const batches={};
      const images=new Map([...parsed.photos].filter(([article])=>
        Object.values(preview.batches).some(list=>list.some(c=>c.article===article && c.after.status!=='СКРЫТ'))));
      for (const [id,list] of Object.entries(preview.batches)) {
        let payload=list.map(({article,version,patch})=>({article,version,patch}));
        if (withPhotos && photoCount) {
          payload=await attachPhotos(payload,images,choice,file.uploaded,uploadSingleImage,
            (n,total)=>setProgress('Загружаем фотографии · '+Math.min(n,total)+' из '+total));
        }
        batches[id]=payload;
      }
      setProgress('Сохраняем товары…');
      const saved={batches,destination,count:preview.count};
      try {
        await saveRegionalCatalog(region,region==='both'?batches:batches[region]);
      } catch(err) {
        if (err.name!=='TypeError' && err.name!=='AbortError') throw err;
        // A dropped connection can occur after commit. Verify before suggesting a retry.
      }
      setFile(null);
      setReplace(false);
      await verify(saved);
    });
  }
  const sourcePrice=String(file?.table.labels[file?.table.columns.price] || '').trim();
  const priceLabel=/^(ррц|rrp)$/i.test(sourcePrice)?'Рекомендованная розничная цена (РРЦ)':sourcePrice || 'Цена из файла';
  const actions=<button type="button" className="ri-primary" disabled={busy || !!blocked}
    onClick={()=>{setConfirming(true);focusPanel();}}>Опубликовать на сайте</button>;
  return <section ref={panel} className="regional-import" aria-label="Каталог по регионам" aria-busy={busy}
    onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(!confirming) load(e.dataTransfer.files[0]);}}>
    <input hidden ref={input} type="file" accept=".xlsx,.xls,.csv" onChange={e=>{load(e.target.files[0]);e.target.value='';}} />
    {busy ? <div className="ri-feedback" role="status"><LoaderCircle className="ri-spin" size={28}/><div>
      <h3>{progress || 'Проверяем файл…'}</h3><p>Оставь страницу открытой до окончания проверки.</p>
    </div></div> : receipt ? <div className="ri-feedback" role="status">
      {receipt.verified?<CircleCheck size={30}/>:<CircleAlert size={30}/>}
      <div><h3>{receipt.verified?'Каталог опубликован':'Публикацию пока не удалось подтвердить'}</h3>
        <p>{receipt.destination} · Позиций — {receipt.count}. {receipt.verified?'Данные на сайте совпадают с проверенным списком.':'Проверь сохранение ещё раз, прежде чем отправлять файл повторно.'}</p>
        <div className="ri-actions">
          {!receipt.verified && <button className="ri-primary" onClick={()=>run(()=>verify(receipt))}>Проверить сохранение</button>}
          <button className="ri-outline" onClick={()=>{setReceipt(null);chooseRegion('');}}>К загрузке файла</button>
        </div>
      </div>
    </div> : !file ? <>
      <div className="ri-drop">
        <div className="ri-icon"><FileSpreadsheet size={26}/></div>
        <div><h3>Каталог по регионам</h3><p>Перетащи сюда прайс или выбери файл. Подойдут Excel и CSV без шаблона.</p>
          <p>Сначала проверим товары. Публикация только после твоего подтверждения.</p></div>
        <button className="ri-primary" onClick={()=>input.current.click()}><Upload size={17}/> Выбрать файл</button>
      </div>
      <details className="ri-details"><summary>Скачать шаблон или каталог региона</summary>
        <div className="ri-actions"><button className="ri-outline" onClick={()=>download(true)}>Скачать шаблон</button>
          <select aria-label="Регион для выгрузки" className="ri-select" value={manualRegion==='both'?'':manualRegion} onChange={e=>chooseRegion(e.target.value)}>
            <option value="">Выбери регион</option>{markets.map(r=><option key={r.id} value={r.id}>{r.names.ru}</option>)}
          </select>
          <button className="ri-outline" disabled={!manualRegion || manualRegion==='both'} onClick={()=>download(false)}>Скачать каталог</button>
        </div>
      </details>
    </> : confirming ? <div className="ri-confirm">
      <h3>Опубликовать изменения на сайте?</h3>
      <p className="ri-place">{destination}</p>
      <p>Товаров — {preview.count}. Новых — {preview.added}. Будет скрыто — {preview.hidden}.</p>
      {file.table.columns.price!=null && <p>Источник цен — {priceLabel}.</p>}
      <p>{withPhotos && photoCount?'Загрузим фотографии для '+photoCount+' позиций.':'Фотографии останутся без изменений.'} Остатки складов не изменятся.</p>
      {issues.length>0 && <p className="ri-alert">Пропускаем строки с ошибками ({issues.length}).</p>}
      {replace && <p className="ri-alert">Товары, которых нет в файле, будут скрыты в выбранном регионе.</p>}
      <div className="ri-actions"><button className="ri-primary" onClick={publish}>Подтвердить публикацию</button>
        <button className="ri-outline" onClick={()=>setConfirming(false)}>Вернуться к проверке</button></div>
    </div> : <>
      <div className="ri-head"><div className="ri-icon"><FileSpreadsheet size={23}/></div>
        <div><h3>{parsed.error?'Проверь столбцы файла':issues.length?'Есть замечания к файлу':'Файл проверен'}</h3><p>{file.name}</p></div>
        <button className="ri-link" onClick={()=>{setFile(null);chooseRegion('');}}>Отменить</button>
      </div>
      {parsed.rows && <>
        <div className="ri-summary">
          <div><b>{parsed.rows.length}</b>товаров в файле</div>
          <div><b>{parsed.photos.size}</b>товаров с фото</div>
          <div><b>{parsed.duplicates.length}</b>повторов объединено</div>
        </div>
        <div className="ri-destination">
          <h4>Где показать товары?</h4>
          {russianPair && <p>НСК — Новосибирск (Сибирь), МСК — Москва.</p>}
          <div className="ri-actions" role="group" aria-label="Регион публикации">
            {[...(russianPair?[{id:'both',names:{ru:'Сибирь и Москва'}}]:[]),...targets].map(r=>
              <button key={r.id} className="ri-option" aria-pressed={region===r.id} onClick={()=>chooseRegion(r.id)}>
                {region===r.id && <Check size={16}/>}{r.names.ru.replace(', Россия','')}
              </button>)}
          </div>
        </div>
      </>}
      <div className="ri-publish">
        <div>{blocked?<strong>{blocked}</strong>:<>
          <strong>{destination} · Товаров — {preview.count}</strong>
          <p>{preview.added===preview.count?'Все товары новые.':'Новых — '+preview.added+'.'} {preview.hidden?'Скроем товаров — '+preview.hidden+'.':''} Остатки не изменятся.</p>
        </>}</div>{actions}
      </div>
      {parsed.rows && <>
        {file.table.columns.price!=null && <p><b>Цена на сайте</b> — {priceLabel}{visibleRegion?' · '+({RUB:'рубли',KZT:'тенге',USD:'доллары США',AED:'дирхамы',CNY:'юани'}[getRegionalCurrency(visibleRegion)]):''}</p>}
        {!!parsed.photos.size && <label className="ri-checkbox"><input type="checkbox" checked={withPhotos} onChange={e=>setWithPhotos(e.target.checked)}/>Добавить фото из файла</label>}
        {file.photoError && <p className="ri-alert">{file.photoError}</p>}
        {!!parsed.unsupported.length && <p className="ri-alert">Не удалось прочитать фото — {parsed.unsupported.join(', ')}</p>}
      </>}
      {!!issues.length && <div className="ri-alert">
        <b>Строки с ошибками ({issues.length})</b>
        <div style={{maxHeight:125,overflow:'auto'}}>{issues.map((message,i)=><p key={i}>{message}</p>)}</div>
        {!!preview?.count && <label className="ri-checkbox"><input type="checkbox" checked={skip} onChange={e=>setSkip(e.target.checked)}/>Пропустить эти строки и опубликовать остальные</label>}
      </div>}
      {parsed.error && <p className="ri-alert" role="alert">{parsed.error}</p>}
      {error && <p className="ri-alert" role="alert">{error}</p>}
      {!!changes.length && <details className="ri-details"><summary>Посмотреть товары, цены и фото</summary>
        {region==='both' && <div className="ri-actions">{['siberia','moscow'].map(id=><button key={id} className="ri-option" aria-pressed={visibleRegion===id} onClick={()=>setView(id)}>{marketName(id)}</button>)}</div>}
        <p>Товаров с автоматически определённой категорией — {parsed.inferred.size}. Если у товара два фото, выбери нужное нажатием. По умолчанию используется первое.</p>
        <div style={{overflow:'auto',maxHeight:360}}>
          <table className="admin-table"><thead><tr>{['Артикул','Фото','Название','Категория','Бренд','Было','Станет','Статус'].map(h=><th key={h}>{h}</th>)}</tr></thead>
          <tbody>{changes.map(({article,before,after})=><tr key={article}><td>{article}</td>
            <td><PhotoChoice options={parsed.photos.get(article)} selected={choice[article]} onSelect={line=>{setChoice({...choice,[article]:line});setWithPhotos(true);}}/></td>
            <td>{after.name}</td><td>{after.category}</td><td>{after.brand || 'LAUTE'}</td>
            <td>{before?price(before):'Новый'}</td><td>{price(after)}</td><td>{after.status}</td></tr>)}</tbody></table>
        </div>
      </details>}
      <details className="ri-details" open={!!parsed.error || advanced} onToggle={e=>setAdvanced(e.currentTarget.open)}>
        <summary>Настроить столбцы, цены и правила обновления</summary>
        <PriceListMapping file={file} update={update} invalid={!!parsed.error}/>
        <p>Пустая цена сохраняет прежнюю, 0 означает «по запросу». Статус «ОБЩИЙ» возвращает настройки общего каталога.</p>
        {preview && <label className="ri-checkbox"><input type="checkbox" checked={replace && !issues.length} disabled={!!issues.length} onChange={e=>setReplace(e.target.checked)}/>Скрыть в выбранных регионах товары, которых нет в файле</label>}
      </details>
    </>}
    {error && !file && <p className="ri-alert" role="alert">{error}</p>}
  </section>;
});
