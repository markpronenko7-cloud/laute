import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, MessageCircle, Search, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { fetchCategories } from '../services/adminApi';
import { getStudioProductPhoto } from '../data/studioProductPhotos';
import { classifyProductImages } from '../utils/imageHelper';
import { searchCatalog, similarRequest, hasStyleRequest } from '../utils/catalogSearch';
import { catalogAnswer } from '../utils/catalogAnswer';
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

const prompts = {
  ru: ['Твой вопрос','Спросить','Ответ по каталогу LAUTE','Открыть карточку','Все результаты','Уточнить вопрос',
    'Какой смеситель подойдёт для кухни с фильтром и почему?', 'Что выбрать для небольшой раковины?', 'Покажи чёрные смесители для кухни', 'Чем отличаются эти модели?'],
  kz: ['Сұрағыңыз','Сұрау','LAUTE каталогы бойынша жауап','Карточканы ашу','Барлық нәтиже','Сұрақты нақтылау',
    'Сүзгісі бар асүйге қандай араластырғыш қолайлы?', 'Шағын қолжуғышқа не таңдау керек?', 'Қара асүй араластырғыш', 'Бұл үлгілердің айырмашылығы қандай?'],
  en: ['Your question','Ask','Answer from the LAUTE catalogue','View product','All results','Refine question',
    'Which kitchen faucet works with a filter and why?', 'What should I choose for a small basin?', 'Show black kitchen faucets', 'How do these models differ?'],
};

export function SmartSearch({ fromHeader, candidates, query, onQuery, onSearch, close, label, placeholder }) {
  const { products, lang, lastArticle, openProductModal, openAIConsultant } = useApp();
  const [dismiss, empty, similar, missing, style, count] = labels[lang] || labels.ru;
  const [question,ask,heading,view,all,refine,kitchen,basin,finish,compare] = prompts[lang] || prompts.ru;
  const [submitted,setSubmitted] = useState(false);
  const [previous,setPrevious] = useState([]);
  const dialog = useRef();
  const input = useRef();
  const [active,setActive] = useState(-1);
  const [settings,setSettings] = useState(null);
  useLayoutEffect(()=>{
    if (!dialog.current.open) dialog.current.showModal();
    input.current.focus();
  },[]);
  useEffect(()=>{
    if (!candidates) fetchCategories().then(setSettings);
  },[candidates]);
  const pool = useMemo(()=>candidates || (settings ? products.filter(p=>p.status !== 'СКРЫТ' &&
    !settings.some(c=>c.name === p.category && c.isVisible === false)) : []),[products,settings,candidates]);
  const answer = useMemo(()=>submitted ? catalogAnswer(pool,query,lang,previous,lastArticle) : null,
    [submitted,pool,query,lang,previous,lastArticle]);
  const options = useMemo(()=>answer?.products || (query.trim() ? searchCatalog(pool,query,'smart',lastArticle).slice(0,6) : []),
    [answer,query,pool,lastArticle]);
  const waiting = !candidates && !settings;
  const update = (value,send=false) => {
    if (answer?.products.length) setPrevious(answer.products.map(p=>p.article));
    setActive(-1);
    setSubmitted(send && !!value.trim());
    onQuery(value);
    dialog.current.scrollTop = 0;
    if (send && value.trim()) input.current.blur();
    else input.current.focus();
  };
  const hasContext = !!lastArticle && pool.some(p=>p.article === lastArticle);
  const choose = product => { dialog.current.close(); close(); openProductModal(product); };
  const exit = action => {
    if (dialog.current.classList.contains('leaving')) return;
    dialog.current.classList.add('leaving');
    setTimeout(()=>{dialog.current?.close();close();action?.();},window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 140);
  };
  return <dialog className="smart-window" data-header-search={fromHeader || undefined} aria-label={label} ref={dialog} onCancel={e=>{e.preventDefault();exit();}}
    onClick={e=>{if(e.target === dialog.current) exit();}}>
    <section>
      <header><strong>{label}</strong><button aria-label={dismiss} onClick={()=>exit()}><X size={21}/></button></header>
      <label htmlFor="smart-question">{question}</label>
      <form onSubmit={e=>{e.preventDefault(); if(options[active]) choose(options[active]); else update(query,true);}}>
        <Search size={22}/>
        <textarea id="smart-question" ref={input} rows={1} enterKeyHint="send" autoComplete="off" maxLength={180} placeholder={placeholder} value={query} aria-label={question}
          role="combobox" aria-expanded={!!options.length} aria-controls="smart-results" aria-autocomplete="list"
          aria-activedescendant={options[active] ? 'match-'+active : undefined} onChange={e=>update(e.target.value)}
          onKeyDown={e=>{
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.form.requestSubmit(); return; }
            if (e.key === 'Escape') { e.preventDefault(); exit(); return; }
            if (!options.length || !['ArrowUp','ArrowDown'].includes(e.key)) return;
            e.preventDefault();
            const next = e.key === 'ArrowDown' ? (active+1)%options.length : active<=0 ? options.length-1 : active-1;
            setActive(next);
            dialog.current.querySelector('#match-'+next)?.scrollIntoView({block:'nearest'});
          }}/>
        <button aria-label={ask} type="submit"><span>{ask}</span><ArrowRight size={20}/></button>
      </form>
      {fromHeader && <button className="consult-link" onClick={()=>exit(openAIConsultant)}>
        <MessageCircle size={18}/>{{ru:'Консультант LAUTE',kz:'LAUTE кеңесшісі',en:'LAUTE consultant'}[lang]}
      </button>}
      {!query.trim() && <>
        <div className="smart-examples">{[kitchen,basin,finish].map(text=>
          <button key={text} onClick={()=>update(text,true)}>{text}<ArrowRight size={16}/></button>)}</div>
        <div className="smart-chips">
          {hasContext && <button onClick={()=>update(similar,true)}>{similar} · {lastArticle}</button>}
          {categories.filter(row=>pool.some(p=>p.category === row[0])).map(row=>{
            const name = row[lang === 'kz' ? 1 : lang === 'en' ? 2 : 0];
            return <button key={name} onClick={()=>update(name,true)}>{name}</button>;
          })}
        </div>
      </>}
      <div role="status" aria-busy={waiting}>
        {waiting ? '…' : answer ? <div className="smart-answer">
          <strong>{heading}</strong><p>{similarRequest(query) && !hasContext ? missing : answer.text}</p>
        </div> : query.trim() && !options.length && <p>{empty}</p>}
      </div>
      {answer && !waiting && <div className="smart-follow">
        <button onClick={()=>{update(query);input.current.select();}}>{refine}</button>
        {options.length > 1 && query !== compare && <button onClick={()=>update(compare,true)}>{compare}</button>}
      </div>}
      {hasStyleRequest(query) && <p>{style}</p>}
      {!!options.length && <p className="smart-count">{answer ? view : count} · {options.length}</p>}
      <div id="smart-results" role="listbox" aria-label={label}>{options.map((p,i)=>{
        const src = getStudioProductPhoto(p,import.meta.env.BASE_URL) || classifyProductImages(p,import.meta.env.BASE_URL).mainPhoto;
        return <button role="option" aria-selected={i===active} key={p.article} id={'match-'+i} onClick={()=>choose(p)}>
          {src && <img alt="" src={src} onError={e=>{e.currentTarget.hidden=true;}}/>}<span><b>{p.article}</b><small>{p.name || p.category}</small>
            {answer && <small>{[p.dimensions,p.material,p.name ? '' : p.color].filter(Boolean).join(' · ')}</small>}</span>
          {answer && <ArrowRight size={18}/>}
        </button>;
      })}</div>
      {!!answer?.total && !answer.contextual && <button className="smart-all" onClick={()=>exit(onSearch)}>{all} · {answer.total} <ArrowRight size={18}/></button>}
    </section>
  </dialog>;
}
