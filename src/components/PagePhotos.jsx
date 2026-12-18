import React, { useEffect, useMemo, useRef, useState } from 'react';
import { categoryPhotos } from '../utils/categoryPhotos';
import { getPublishedPage } from '../utils/pagePublication';
import { draftKey, pageNames, photoSlots } from '../data/pagePhotos';
import { resolveMediaUrl, savePagePhoto, uploadSingleImage } from '../services/adminApi';
import './page-photos.css';

function ContextPreview({ slug, slot, url }) {
  const frame = useRef();
  const [message,setMessage] = useState('Открываю страницу…');
  useEffect(() => {
    let tries = 0;
    const timer = setInterval(() => {
      const doc = frame.current?.contentDocument;
      const main = doc?.querySelector('main');
      if (++tries > 50) {
        clearInterval(timer);
        setMessage('Не удалось выделить фото. Проверь страницу и язык.');
        return;
      }
      if (!main) return;
      const source = new URL(resolveMediaUrl(slot.src), location.href).href;
      const slide = slot.slide;
      const target = slide != null ? main.querySelector('[data-slide-key="' + CSS.escape(slot.key) + '"] .hero-slide-bg')
        : slot.key === 'showroom' ? main.querySelector('.buy-heading')
        : main.querySelector('[data-photo="' + CSS.escape(slot.key) + '"]') || [...main.querySelectorAll('img,video')].find(el => el.src === source || el.poster === source);
      if (!target) return;
      clearInterval(timer);
      if (slide != null) {
        target.closest('.hero-carousel-section').dispatchEvent(new CustomEvent('laute:preview-slide', { detail: slot.key }));
      }
      const trigger = target.closest('.company-process')?.querySelector('.company-process-trigger');
      if (trigger?.ariaExpanded === 'false') trigger.click();
      const src = resolveMediaUrl(url);
      if (target.tagName === 'IMG') target.src = src;
      else if (target.tagName === 'VIDEO') target.poster = src;
      else if (slot.key === 'showroom') target.style.setProperty('--showroom', 'url("' + src + '")');
      else target.style.backgroundImage = 'url("' + src + '")';
      target.style.outline = '3px solid #53dcff';
      target.style.outlineOffset = '-4px';
      target.scrollIntoView({ block:'center', inline:'center', behavior:'instant' });
      setMessage('');
    }, 200);
    return () => clearInterval(timer);
  }, [slot, url]);
  return <>{message && <p role="status">{message}</p>}
    <iframe ref={frame} inert="" title="Расположение на странице" src={import.meta.env.BASE_URL + (slug === 'home' ? '' : '?/' + slug)} />
  </>;
}

function PhotoDialog({ entry, files, close, onSaved, readOnly, refresh }) {
  const ref = useRef();
  const { page, slot, path } = entry;
  const draft = page.photoDrafts?.[draftKey(slot)];
  const [url,setUrl] = useState(draft || slot.src);
  const [preview,setPreview] = useState(entry.preview);
  const [progress,setProgress] = useState('');
  const busy = Boolean(progress);
  const unchanged = !url || resolveMediaUrl(url) === resolveMediaUrl(slot.src);
  const hint = unchanged ? 'Выбери другое фото из библиотеки или загрузи файл.'
    : url === draft ? 'Выбран сохранённый черновик. Его можно опубликовать.'
    : draft ? 'Здесь уже есть черновик. При публикации выбранного фото он сохранится.'
    : 'Можно опубликовать выбранное фото сразу или сохранить его на потом.';
  const [error,setError] = useState('');
  useEffect(() => { ref.current.showModal(); }, []);
  const run = async (message, action) => {
    setProgress(message);
    setError('');
    try { await action(); } catch (e) { setError(e.message); }
    finally { setProgress(''); }
  };
  const save = (src, publish = false) => run(publish ? 'Проверяю и публикую фото…' : 'Сохраняю изменения…', async () => {
    if (src) {
      const image = new Image();
      image.src = resolveMediaUrl(src);
      try { await image.decode(); } catch { throw new Error('Не удалось открыть фото. Выбери другой файл.'); }
    }
    const saved = await savePagePhoto(page, slot, src, publish);
    onSaved(saved, publish ? 'Фото опубликовано' : src ? 'Черновик фото сохранён' : 'Черновик фото удалён');
  });
  return <dialog ref={ref} className="photo-dialog" aria-label={path} onCancel={e => busy ? e.preventDefault() : close()}>
    <header><strong>{path}</strong><button className="admin-btn admin-btn-outline" disabled={busy} onClick={close}>Закрыть</button></header>
    <p>{slot.impact || 'Замена только в этом месте'} · {slot.languages?.join(' / ').toUpperCase() || 'Все языки'} · компьютер и телефон</p>
    {page.status === 'ЧЕРНОВИК' && <p>У страницы есть отдельный черновик. Он останется без изменений. Проверь фото перед его публикацией.</p>}
    <div className="photo-actions"><button className="admin-btn admin-btn-outline" onClick={()=>setPreview(!preview)}>{preview ? 'К выбору фото' : 'На странице'}</button>
      {!readOnly && <label className="admin-btn admin-btn-outline">Загрузить с устройства
        <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" disabled={busy} onChange={e=>{
          const file = e.target.files[0];
          e.target.value = '';
          if (file) run('Загружаю фото…', async () => {
            if (file.size > 20*1024*1024) throw new Error('Максимальный размер — 20 МБ');
            const result = await uploadSingleImage(file);
            if (!result?.url) throw new Error('Сервер не вернул адрес фото');
            setUrl(result.url);
            setPreview(false);
            refresh();
          });
        }}/>
      </label>}
    </div>
    {preview ? <ContextPreview slug={page.slug} slot={slot} url={url}/> : <>
      <div className="photo-pair">{[slot.src,url].map((src,i)=><figure key={i}><img alt="" src={resolveMediaUrl(src)}/><figcaption>{i ? url === draft ? 'Черновик' : 'Предпросмотр' : 'Сейчас на сайте'}</figcaption></figure>)}</div>
      {!readOnly && <details><summary>Выбрать из библиотеки</summary><div className="photo-library">{files.map((file,i)=>
        <button key={file.url} disabled={busy} aria-pressed={file.url === url} onClick={()=>{setError('');setUrl(file.url);}}><img loading="lazy" src={resolveMediaUrl(file.url)} alt={file.label || 'Фото ' + (i+1)}/></button>)}</div></details>}
    </>}
    {error && <p role="alert">{error}</p>}

    {!readOnly && <footer className="photo-actions">
      <span role="status" style={{width:'100%'}}>{progress || hint}</span>
      {draft && <button className="admin-btn admin-btn-outline" disabled={busy} onClick={()=>save(null)}>Отменить замену</button>}
      <button className="admin-btn admin-btn-outline" disabled={busy || unchanged || !!draft} onClick={()=>save(url)}>Сохранить черновик</button>
      <button className="admin-btn admin-btn-primary" disabled={busy || unchanged} onClick={()=>save(url,true)}>Опубликовать только это фото</button>
    </footer>}
  </dialog>;
}

export function PagePhotos({ pages, products, settings, content, files, initial, onSaved, readOnly, refresh }) {
  const [slug,setSlug] = useState(initial);
  const [entry,setEntry] = useState(null);
  const [query,setQuery] = useState('');
  const categories = useMemo(()=>{
    const catalog = getPublishedPage(pages.find(p=>p.slug === 'catalog'),true);
    return categoryPhotos(products,settings,(key,src)=>resolveMediaUrl(catalog?.photos?.[key] || src));
  },[pages,products,settings]);
  const groups = useMemo(()=>pages.map(page=>{
    const name = pageNames[page.slug] || page.title;
    const items = photoSlots(page,content,categories).map(slot=>({page,slot,path:[name,slot.title,slot.label].join(' → ')}));
    return { page,name,items };
  }),[pages,content,categories]);
  const all = groups.flatMap(group=>group.items);
  const library = new Map(files.map(file=>[resolveMediaUrl(file.url),file]));
  for (const {slot,path} of all) library.set(resolveMediaUrl(slot.src),{url:slot.src,label:path});
  const visible = groups.filter(group=>!slug || group.page.slug === slug).map(group=>({...group,
    items:group.items.filter(item=>item.path.toLowerCase().includes(query.trim().toLowerCase()))}));
  return <section className="page-photos">
    <div className="photo-actions"><select aria-label="Страница сайта" value={slug} onChange={e=>setSlug(e.target.value)}>
      <option value="">Все страницы</option>{groups.map(({name,page})=><option key={page.id} value={page.slug}>{name}</option>)}
    </select><input placeholder="Найти блок или фото" aria-label="Найти блок или фото" value={query} onChange={e=>setQuery(e.target.value)}/></div>
    {!visible.some(g=>g.items.length) && <p>Нет подходящих фотографий опубликованной страницы.</p>}
    {visible.map(({name,page,items})=>items.length > 0 && <section key={page.id}><h2>{name}</h2>
      <div className="photo-grid">{items.map(item=>{
        const {slot} = item;
        const id = draftKey(slot);
        const shared = all.filter(other=>other !== item && resolveMediaUrl(other.slot.src) === resolveMediaUrl(slot.src));
        return <article key={id}><img loading="lazy" src={resolveMediaUrl(slot.src)} alt={slot.label}/>
          <div><small>{name} → {slot.title} →</small><h3>{slot.label}</h3>
            {slot.languages?.length < 3 && <small>{slot.languages.join(' / ').toUpperCase()}</small>}
            {slot.impact && <p>{slot.impact}</p>}
            {shared.length > 0 && <details><summary>Другие места с этим файлом ({shared.length}) не изменятся.</summary>{shared.map(s=><p key={s.path}>{s.path}</p>)}</details>}
            {page.photoDrafts?.[id] && <strong>Есть черновик фото</strong>}
          </div>
          <div className="photo-actions"><button className="admin-btn admin-btn-primary" disabled={readOnly} onClick={()=>setEntry(item)}>Заменить фото</button>
            <button className="admin-btn admin-btn-outline" onClick={()=>setEntry({...item,preview:true})}>На странице</button></div>
        </article>;
      })}</div></section>)}
    {entry && <PhotoDialog entry={entry} files={[...library.values()]} readOnly={readOnly} refresh={refresh} close={()=>setEntry(null)}
      onSaved={(saved,message)=>{setEntry(null);onSaved(saved,message);}}/>}
  </section>;
}
