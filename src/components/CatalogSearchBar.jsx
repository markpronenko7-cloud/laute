import React, { useEffect, useRef, useState } from 'react';
import { SmartSearch } from './SmartSearch';
import { ArrowRight, Search, Sparkles } from 'lucide-react';
import { useApp } from '../context/AppContext';

const searchLabels = {
  ru: ['Поиск товаров', 'Артикул или название', 'Обычный', 'Умный', 'Найти', 'Вопрос о товарах'],
  kz: ['Өнім іздеу', 'Артикул не атауы', 'Қалыпты', 'Ақылды', 'Іздеу', 'Өнім туралы сұрақ'],
  en: ['Product search', 'SKU, name or collection', 'Standard', 'Smart', 'Search', 'Ask about a product'],
};

const smartSearchLabels = { ru: 'Умный поиск', kz: 'Ақылды іздеу', en: 'Smart search' };

export function CatalogSearchBar({ candidates, query, mode, onQuery, onMode, onSearch, smartOnly = false }) {
  const { lang } = useApp();
  const [label, placeholder, standard, smart, submit, example] = searchLabels[lang] || searchLabels.ru;
  const [open, setOpen] = useState(false);
  const trigger = useRef();
  const searchLabel = smartSearchLabels[lang] || smartSearchLabels.ru;
  const hint = { ru:'Модель, артикул или вопрос', kz:'Модель, артикул немесе сұрақ', en:'Model, SKU or question' }[lang];
  useEffect(() => {
    if (!smartOnly) return;
    const shortcut = event => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey || event.target.isContentEditable ||
          event.target.closest('input, textarea, select') || document.querySelector('dialog[open], [aria-modal=true]')) return;
      event.preventDefault();
      setOpen(true);
    };
    document.addEventListener('keydown', shortcut);
    return () => document.removeEventListener('keydown', shortcut);
  }, [smartOnly]);
  if (smartOnly) return <>
    <button className="search-launch" type="button" ref={trigger} aria-haspopup="dialog" aria-keyshortcuts="/"
      onClick={() => setOpen(true)}>
      <span className="search-gem"><Sparkles size={24} aria-hidden="true"/></span>
      <span className="search-prompt"><strong>{searchLabel}</strong><span>{query || hint}</span></span>
      <kbd>/</kbd><span className="search-go"><Search size={22} aria-hidden="true"/></span>
    </button>
    {open && <SmartSearch query={query} onQuery={onQuery} label={searchLabel} placeholder={hint}
      onSearch={onSearch} close={() => {setOpen(false);trigger.current?.focus({preventScroll:true});}}/>}
  </>;
  return (<>
    <form className="catalog-search-bar" data-search-mode={mode} role="search" aria-label={label} onSubmit={e => {
      e.preventDefault();
      if (mode === 'smart') setOpen(true);
      else onSearch();
    }}>
      <div className="search-box">
        <Search size={18} className="search-icon" aria-hidden="true" />
        <input ref={trigger} className="search-input" onClick={()=>mode === 'smart' && setOpen(true)}
          onKeyDown={e=>{ if (mode === 'smart' && e.key === 'ArrowDown') {e.preventDefault();setOpen(true);} }}
          aria-haspopup={mode === 'smart' ? 'dialog' : undefined} type="search" maxLength={180} aria-label={label} placeholder={mode === 'smart' ? example : placeholder}
          value={query} onChange={event => {onQuery(event.target.value); if (mode === 'smart' && event.target.value) setOpen(true);}} />
      </div>
      <div className="catalog-search-modes" role="group" aria-label={label}>
        <button type="button" aria-pressed={mode === 'standard'} onClick={() => onMode('standard')}>{standard}</button>
        <button type="button" aria-pressed={mode === 'smart'} onClick={() => {onMode('smart');setOpen(true);}}>
          <Sparkles size={14} aria-hidden="true" />{smart}
        </button>
      </div>
      <button type="submit" className="btn btn-primary">
        {submit}<ArrowRight size={16} aria-hidden="true" />
      </button>
    </form>
    {open && <SmartSearch candidates={candidates} query={query} onQuery={onQuery} label={smartSearchLabels[lang]} placeholder={example} onSearch={onSearch} close={()=>{setOpen(false);trigger.current?.focus({preventScroll:true});}}/>}
    </>
  );
}
