import React, { useEffect, useRef, useState } from 'react';
import { SmartSearch } from './SmartSearch';
import { Search } from 'lucide-react';
import { useApp } from '../context/AppContext';

export const smartSearchLabels = { ru: 'Умный поиск', kz: 'Ақылды іздеу', en: 'Smart search' };

export const smartHints = { ru:'Модель, артикул или вопрос', kz:'Модель, артикул немесе сұрақ', en:'Model, SKU or question' };

export function CatalogSearchBar({ candidates, query, onQuery, onSearch }) {
  const { lang } = useApp();
  const [open, setOpen] = useState(false);
  const trigger = useRef();
  const searchLabel = smartSearchLabels[lang] || smartSearchLabels.ru;
  const hint = smartHints[lang];
  useEffect(() => {
    const shortcut = event => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey || event.target.isContentEditable ||
          event.target.closest('input, textarea, select') || document.querySelector('dialog[open], [aria-modal=true]')) return;
      event.preventDefault();
      setOpen(true);
    };
    document.addEventListener('keydown', shortcut);
    return () => document.removeEventListener('keydown', shortcut);
  }, []);
  return <>
    <button className="search-launch" type="button" ref={trigger} aria-haspopup="dialog" aria-keyshortcuts="/"
      onClick={() => setOpen(true)}>
      <span className="search-prompt"><strong>{searchLabel}</strong><span>{query || hint}</span></span>
      <span className="search-go"><Search size={22} aria-hidden="true"/></span>
    </button>
    {open && <SmartSearch candidates={candidates} query={query} onQuery={onQuery} label={searchLabel} placeholder={hint}
      onSearch={onSearch} close={() => {setOpen(false);trigger.current?.focus({preventScroll:true});}}/>}
  </>;
}
