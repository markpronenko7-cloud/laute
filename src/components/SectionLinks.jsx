import React from 'react';
import { ArrowUpRight } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { getNavigation, shortNavLabel } from '../utils/contentSettings';

const scenes = {
  catalog: 'campaign/link.webp',
  company: 'factory/metal-study.webp',
  partners: 'partnership/design-study.webp',
  'where-to-buy': 'partnership/laute-showroom.webp',
  service: 'factory/laute-process-polishing-v2.webp',
  contacts: 'campaign/partner-solana.webp'
};

export function SectionLinks() {
  const { siteContent, lang, t, navigateTo } = useApp();
  const links = getNavigation(siteContent, lang, t).filter(item => item.route !== 'home');
  const label = {ru:'Разделы сайта', kz:'Сайт бөлімдері', en:'Explore LAUTE'}[lang];
  const base = import.meta.env.BASE_URL;
  if (!links.length) return null;
  return <nav className="section-links" aria-label={label}>
    {links.map(({route, label}) => (
      <a key={route} href={base + route} title={label}
        style={{backgroundImage:`url("${base}images/${scenes[route]}")`}}
        onClick={event => {
          if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          navigateTo(route);
        }}>
        <ArrowUpRight size={17} aria-hidden="true"/>
        <span>{shortNavLabel(label)}</span>
      </a>
    ))}
  </nav>;
}
