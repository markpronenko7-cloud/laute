import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Search, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { fetchCategories } from '../services/adminApi';
import { getStudioProductPhoto } from '../data/studioProductPhotos';
import { classifyProductImages } from '../utils/imageHelper';
import { searchCatalog, similarRequest, hasStyleRequest } from '../utils/catalogSearch';
import './smart-search.css';

const labels = {
  ru:['Закрыть','Нет совпадений. Попробуй другую категорию или артикул.','Покажи похожие модели','Сначала открой карточку товара.','Стиль указан не у всех моделей. Показываем совпадения по типу и характеристикам.','Найдено'],
  kz:['Жабу','Өнім табылмады. Басқа санатты немесе артикулды таңда.','Ұқсас модельдер','Алдымен өнімді аш.','Стиль барлық үлгілерде көрсетілмеген. Түрі мен сипаттамалары бойынша нәтижелер.','Табылды'],
  en:['Close','No matches. Try another category or SKU.','Similar models','Open a product first.','Style is not listed for every model. Results include matches by type and specifications.','Matches'],
};
const categories = [
  ['Кухонные смесители','Асүй араластырғыштары','Kitchen faucets'],
  ['Смесители для раковины','Қолжуғыш араластырғыштары','Basin faucets'],
  ['Смесители для ванны','Ванна араластырғыштары','Bath faucets'],
  ['Душевые системы и гарнитуры','Душ жүйесі','Shower systems'],
  ['Бюджетные душевые кабины','Душ кабинасы','Shower cabins'],
  ['Картриджи','Картридж','Cartridges'],
];

export function SmartSearch({ candidates, query, onQuery, onSearch, close, label, placeholder, submit }) {
  const { products, lang, lastArticle, openProductModal } = useApp();
  const [dismiss, empty, similar, missing, style, count] = labels[lang] || labels.ru;
  const dialog = useRef();
  const input = useRef();
  const [active,setActive] = useState(-1);
  const [settings,setSettings] = useState(null);
  useEffect(()=>{
    if (!dialog.current.open) dialog.current.showModal();
    input.current.focus();
    if (!candidates) fetchCategories().then(setSettings);
  },[candidates]);
  const pool = useMemo(()=>candidates || (settings ? products.filter(p=>p.status !== 'СКРЫТ' &&
    !settings.some(c=>c.name === p.category && c.isVisible === false)) : []),[products,settings,candidates]);
  const matches = useMemo(()=>searchCatalog(pool, query, 'smart', lastArticle),[pool,query,lastArticle]);
  const options = matches.slice(0,6);
  const hasContext = !!lastArticle && pool.some(p=>p.article === lastArticle);
  const choose = product => { dialog.current.close(); close(); openProductModal(product); };
  const change = value => { setActive(-1); onQuery(value); input.current.focus(); };
  const exit = action => {
    if (dialog.current.classList.contains('leaving')) return;
    dialog.current.classList.add('leaving');
    setTimeout(()=>{dialog.current?.close();close();action?.();},window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 140);
  };
  return <dialog className="smart-window" aria-label={label} ref={dialog} onCancel={e=>{e.preventDefault();exit();}}
    onClick={e=>{if(e.target === dialog.current) exit();}}>
    <section>
      <header><strong>{label}</strong><button aria-label={dismiss} onClick={()=>exit()}><X size={21}/></button></header>
      <form onSubmit={e=>{e.preventDefault(); if(options[active]) choose(options[active]); else exit(onSearch);}}>
        <Search size={22}/>
        <input ref={input} type="search" autoComplete="off" maxLength={180} placeholder={placeholder} value={query} aria-label={label}
          role="combobox" aria-expanded={!!options.length} aria-controls="smart-results" aria-autocomplete="list"
          aria-activedescendant={options[active] ? 'match-'+active : undefined} onChange={e=>change(e.target.value)}
          onKeyDown={e=>{
            if (e.key === 'Escape') { e.preventDefault(); exit(); return; }
            if (!options.length || !['ArrowUp','ArrowDown'].includes(e.key)) return;
            e.preventDefault();
            const next = e.key === 'ArrowDown' ? (active+1)%options.length : active<=0 ? options.length-1 : active-1;
            setActive(next);
            dialog.current.querySelector('#match-'+next)?.scrollIntoView({block:'nearest'});
          }}/>
        <button aria-label={submit}><ArrowRight size={22}/></button>
      </form>
      <div className="smart-chips">
        {hasContext && <button onClick={()=>change(similar)}>{similar} · {lastArticle}</button>}
        {categories.filter(row=>pool.some(p=>p.category === row[0])).map(row=>{
          const name = row[lang === 'kz' ? 1 : lang === 'en' ? 2 : 0];
          return <button key={name} onClick={()=>change(name)}>{name}</button>;
        })}
      </div>
      <p role="status">{matches.length ? count + ' · ' + matches.length : similarRequest(query) && !hasContext ? missing : empty}</p>
      {hasStyleRequest(query) && <p>{style}</p>}
      <div id="smart-results" role="listbox" aria-label={label}>{options.map((p,i)=>{
        const src = getStudioProductPhoto(p,import.meta.env.BASE_URL) || classifyProductImages(p,import.meta.env.BASE_URL).mainPhoto;
        return <button role="option" aria-selected={i===active} key={p.article} id={'match-'+i} onClick={()=>choose(p)}>
          {src && <img alt="" src={src}/>}<span><b>{p.article}</b><small>{p.name || p.category}</small></span>
        </button>;
      })}</div>
      {!!matches.length && <button className="smart-all" onClick={()=>exit(onSearch)}>{submit} · {matches.length} <ArrowRight size={18}/></button>}
    </section>
  </dialog>;
}
