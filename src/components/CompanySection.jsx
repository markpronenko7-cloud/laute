import { OfficeLinks } from './OfficeLinks';
import React, { useEffect, useId, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUpRight, CheckCircle2, ChevronDown, Play, Plus } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { resolveMediaUrl, submitLeadInquiry } from '../services/adminApi';
import { PARTNER_REGIONS, getPartnerRegion } from '../data/regionsData';
import { getCompanyMilestones, getCompanyProcessMedia, getVisibleCompanyProcesses, localizeCompanyBlock } from '../data/factoryStory';
import { InquiryFeedback } from './InquiryFeedback';
import { isSafeActionLink } from './SiteAction';
import { CompanyMedia } from './CompanyMedia';
import { CompanyMap } from './CompanyAtlas';
import { CampaignBanner } from './CampaignBanner';
import './company-page.css';

const words = {
  ru: { partner: 'Обсудить сотрудничество', production: 'Увидеть производство', catalog: 'Перейти в каталог', contacts: 'Контакты команды', service: 'Обратиться в сервис', more: 'Офисы и склады · адреса из презентации', source: 'Материалы страницы', name: 'ФИО', business: 'Формат бизнеса · можно несколько', city: 'Город', email: 'Email', phone: 'Телефон', message: 'Ваш запрос', region: 'Регион обращения', send: 'Отправить заявку', success: 'Заявка зарегистрирована. Команда LAUTE свяжется с тобой.', notice: 'Отправляя заявку, вы передаёте эти данные команде LAUTE для ответа на обращение.', map: 'Международная сеть LAUTE', archive: 'Историческая ссылка на Amazon', range: 'В каталоге старого сайта: смесители для кухни и ванной, душевая программа, аксессуары, комплектующие, линия «Управляй водой» и многофункциональные мойки.', care: 'Гарантия конкретной модели определяется её талоном. Сохрани талон и упаковку. Для сервиса нужны описание неисправности, фото или видео изделия и дефекта, а также чек. Повреждения при неквалифицированной установке и применение агрессивных чистящих средств исключены из гарантийного обслуживания.', response: 'На исходной странице указан обратный звонок в течение дня. Точный срок ответа уточняется при обращении.' },
  en: { partner: 'Discuss a partnership', production: 'Explore production', catalog: 'Browse the catalog', contacts: 'Current contacts', service: 'Contact service', more: 'Offices and warehouses · presentation addresses', source: 'Page sources', name: 'Full name', business: 'Business type · select all that apply', city: 'City', email: 'Email', phone: 'Phone', message: 'Your enquiry', region: 'Enquiry region', send: 'Send enquiry', success: 'Your enquiry has been registered. The LAUTE team will contact you.', notice: 'By submitting, you share these details with the LAUTE team so they can respond to your enquiry.', map: 'LAUTE international network', archive: 'Historical Amazon link', range: 'The original catalog includes kitchen and bathroom faucets, shower products, accessories, spare parts, the “Control Water” component line and multifunctional sinks.', care: 'The warranty card defines the warranty for each model. Keep the card and packaging. For service, prepare a fault description, photos or video of the product and defect, and the receipt. Damage from unqualified installation and the use of aggressive cleaning agents are excluded from warranty service.', response: 'The source page mentions a callback within a day. Confirm the current response time when enquiring.' },
  kz: { partner: 'Серіктестікті талқылау', production: 'Өндірісті көру', catalog: 'Каталогқа өту', contacts: 'Қазіргі байланыс деректері', service: 'Сервиске хабарласу', more: 'Бастапқы картадағы мекенжайлар', source: 'Парақша дереккөздері', name: 'Аты-жөні', business: 'Бизнес түрі · бірнешеуін таңдауға болады', city: 'Қала', email: 'Email', phone: 'Телефон', message: 'Сұрағыңыз', region: 'Өтініш өңірі', send: 'Өтініш жіберу', success: 'Өтініш тіркелді. LAUTE тобы сізбен хабарласады.', notice: 'Өтініш жіберу арқылы жауап алу үшін осы деректерді LAUTE тобына бересіз.', map: 'laute.ltd картасындағы нүктелердің сызбасы', archive: 'Amazon-дағы бұрынғы сілтеме', range: 'Бастапқы каталогта асүй және ванна араластырғыштары, душ өнімдері, аксессуарлар, қосалқы бөлшектер, «Суды басқар» желісі және көпфункциялы жуғыштар бар.', care: 'Әр модельдің кепілдігі оның талонымен анықталады. Талон мен қаптаманы сақтаңыз. Сервиске ақау сипаттамасы, өнім мен ақаудың фотосы немесе бейнесі және чек қажет. Біліксіз орнатудан болған зақымдар мен агрессивті тазартқыштарды қолдану кепілдікке кірмейді.', response: 'Бастапқы парақшада бір күн ішінде кері қоңырау көрсетілген. Қазіргі жауап беру мерзімін өтініш бергенде нақтылаңыз.' }
};

function CompanyInquiry({ block, isEditor, w }) {
  const { region, lang } = useApp();
  const [values, setValues] = useState({ contactPerson: '', city: '', email: '', phone: '', comment: '', businessFormats: [], region: getPartnerRegion(region || 'siberia') });
  const [sending, setSending] = useState(false), [error, setError] = useState(''), [sent, setSent] = useState(false);
  const guard = useRef(false);
  const set = (key, value) => setValues(v => ({ ...v, [key]: value }));
  const submit = async e => {
    e.preventDefault();
    if (isEditor || guard.current) return;
    guard.current = true; setSending(true); setError('');
    try { await submitLeadInquiry({ source: 'company_partner', ...values }); setSent(true); }
    catch (err) { setError(err.message || (lang === 'en' ? 'Please try again.' : lang === 'kz' ? 'Қайталап көріңіз.' : 'Повтори попытку.')); }
    finally { guard.current = false; setSending(false); }
  };
  return <div className="company-inquiry-layout"><div><span className="company-kicker">{lang === 'en' ? 'PARTNERSHIP' : lang === 'kz' ? 'СЕРІКТЕСТІК' : 'СОТРУДНИЧЕСТВО'}</span><h2>{block.title}</h2><p>{block.subtitle}</p></div>
    {sent ? <div className="company-success" role="status"><CheckCircle2 size={32}/><p>{w.success}</p></div> : <form onSubmit={submit} className="company-form">
      <InquiryFeedback sending={sending} error={error}/>
      <label>{w.name} *<input autoComplete="name" required maxLength={160} value={values.contactPerson} onChange={e => set('contactPerson', e.target.value)}/></label>
      <fieldset><legend>{w.business}</legend><div className="company-choices">{(block.items || []).map((option, i) => {
        const value = option.id || `business-${i}`;
        const checked = values.businessFormats.some(x => x.id === value);
        return <label key={value}><input type="checkbox" checked={checked} onChange={e => set('businessFormats', e.target.checked ? [...values.businessFormats, { id: value, label: option.title }] : values.businessFormats.filter(x => x.id !== value))}/><span>{option.title}</span></label>;
      })}</div></fieldset>
      <div className="company-field-pair"><label>{w.region}<select value={values.region} onChange={e => set('region', e.target.value)}>{PARTNER_REGIONS.map(r => <option key={r.id} value={r.id}>{r.names[lang] || r.names.ru}</option>)}</select></label><label>{w.city} *<input required autoComplete="address-level2" maxLength={160} value={values.city} onChange={e => set('city', e.target.value)}/></label></div>
      <div className="company-field-pair"><label>{w.email} *<input required type="email" autoComplete="email" maxLength={254} value={values.email} onChange={e => set('email', e.target.value)}/></label><label>{w.phone} *<input required type="tel" autoComplete="tel" maxLength={50} value={values.phone} onChange={e => set('phone', e.target.value)}/></label></div>
      <label>{w.message}<textarea rows={4} maxLength={5000} value={values.comment} onChange={e => set('comment', e.target.value)}/></label>
      <p className="company-small">{w.notice}</p><button type="submit" className="btn btn-primary" disabled={sending || isEditor} aria-busy={sending}><span>{w.send}</span><ArrowUpRight size={18}/></button>
    </form>}
  </div>;
}

function CompanyProcessVideo({ item, w, lang }) {
  return <figure className="company-process-film"><div className="company-process-player">
    <CompanyMedia video videoUrl={item.videoUrl} posterUrl={item.posterUrl || item.imageUrl} title={item.title} lang={lang}>
      <img className="company-process-preview" src={resolveMediaUrl(item.posterUrl || item.imageUrl)} alt="" loading="lazy" width="720" height="960"/>
      <span className="company-process-play"><span><Play size={27} fill="currentColor" aria-hidden="true"/></span><span>{w.watch}<small>{item.durationLabel}</small></span></span>
    </CompanyMedia>
  </div><figcaption><span>{w.note}</span><span>{item.durationLabel}</span></figcaption></figure>;
}

function CompanyProduction({ items: sourceItems = [], label, lang }) {
  const items = getVisibleCompanyProcesses(sourceItems).map(getCompanyProcessMedia);
  const [expanded, setExpanded] = useState(0);
  const triggers = useRef([]);
  const id = useId();
  const toggle = index => setExpanded(current => current === index ? null : index);
  const moveFocus = (event, index) => {
    const target = { ArrowDown: (index + 1) % items.length, ArrowUp: (index - 1 + items.length) % items.length, Home: 0, End: items.length - 1 }[event.key];
    if (target === undefined) return;
    event.preventDefault(); triggers.current[target]?.focus();
  };
  if (!items.length) return null;
  const w = {
    ru: { photo: 'В деталях', note: 'Съёмка на производстве', index: 'Внутри производства', count: 'процессов', watch: 'Смотреть процесс' },
    en: { photo: 'A closer look', note: 'Factory footage', index: 'Inside production', count: 'processes', watch: 'Watch the process' },
    kz: { photo: 'Жақыннан қарау', note: 'Өндірістегі түсірілім', index: 'Өндіріс ішінде', count: 'үдеріс', watch: 'Үдерісті көру' }
  }[lang === 'en' || lang === 'kz' ? lang : 'ru'];
  return <div className="company-processes" aria-label={label}>
    <div className="company-processes-index"><span>{w.index}</span><span>{String(items.length).padStart(2, '0')} / {w.count}</span></div>
    {items.map((item, i) => <article className={`company-process${expanded === i ? ' is-open' : ''}`} key={item.processId || i}>
      <h3><button ref={node => { triggers.current[i] = node; }} className="company-process-trigger" type="button" id={`${id}-trigger-${i}`} aria-expanded={expanded === i} aria-controls={`${id}-stage-${i}`} onClick={() => toggle(i)} onKeyDown={event => moveFocus(event, i)}>
        <span className="company-process-thumb" aria-hidden="true"><img src={resolveMediaUrl(item.imageUrl)} alt="" loading="lazy" decoding="async" width="120" height="90"/></span>
        <span className="company-process-title"><span className="company-process-number">{String(i + 1).padStart(2, '0')} / LAUTE</span><span>{item.title}</span><span className="company-process-action">{lang === 'en' ? (expanded === i ? 'Close details' : 'Explore this process') : lang === 'kz' ? (expanded === i ? 'Жабу' : 'Үдерісті ашу') : (expanded === i ? 'Свернуть подробности' : 'Открыть процесс')}</span></span>
        {item.videoUrl && <span className="company-process-length"><Play size={12} fill="currentColor" aria-hidden="true"/>{item.durationLabel}</span>}<span className="company-process-toggle"><ChevronDown size={20} aria-hidden="true"/></span>
      </button></h3>
      <div className="company-process-reveal" id={`${id}-stage-${i}`} role="region" aria-labelledby={`${id}-trigger-${i}`} aria-hidden={expanded !== i} inert={expanded === i ? undefined : ''}>
        <div className="company-process-clip"><div className="company-process-body">
          {item.videoUrl && <CompanyProcessVideo key={item.videoUrl} item={item} w={w} lang={lang}/>}
          <div className="company-process-story"><span className="company-process-eyebrow">{w.photo}</span><p>{item.desc}</p>
            <figure><CompanyMedia imageUrl={item.imageUrl} title={item.title} lang={lang}><img src={resolveMediaUrl(item.imageUrl)} alt={item.title} loading="lazy" decoding="async" width="1536" height="1024"/></CompanyMedia><figcaption><span>{item.title}</span><span>{String(i + 1).padStart(2, '0')} / {String(items.length).padStart(2, '0')}</span></figcaption></figure>
          </div>
        </div></div>
      </div>
    </article>)}
  </div>;
}

function CompanyMilestones({ items, lang }) {
  const track = useRef(null);
  const id = useId();
  const [ends, setEnds] = useState({ start: true, end: false });
  const cards = getCompanyMilestones(items, lang);
  const [label, previous, next] = {
    ru: ['Ключевые вехи LAUTE', 'Предыдущие события', 'Следующие события'],
    en: ['LAUTE milestones', 'Previous milestones', 'Next milestones'],
    kz: ['LAUTE тарихындағы маңызды кезеңдер', 'Алдыңғы оқиғалар', 'Келесі оқиғалар']
  }[lang] || ['LAUTE milestones', 'Previous milestones', 'Next milestones'];

  const measure = () => {
    const list = track.current;
    if (!list) return;
    const start = list.scrollLeft <= 1;
    const end = list.scrollLeft + list.clientWidth >= list.scrollWidth - 1;
    setEnds(current => current.start === start && current.end === end ? current : { start, end });
  };
  useEffect(() => {
    if (!track.current) return;
    const observer = new ResizeObserver(measure);
    observer.observe(track.current);
    measure();
    return () => observer.disconnect();
  }, [cards.length]);

  const move = key => {
    const list = track.current;
    if (!list) return;
    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
    if (key === 'Home' || key === 'End') {
      list.scrollTo({ left: key === 'Home' ? 0 : list.scrollWidth, behavior });
      return;
    }
    const [first, second] = list.children;
    if (second) list.scrollBy({ left: (second.offsetLeft - first.offsetLeft) * (key === 'ArrowRight' ? 1 : -1), behavior });
  };
  if (!cards.length) return null;
  return <div className="company-milestone-strip">
    <div className="company-milestone-nav">
      <h3 id={id + '-title'}>{label}</h3>
      <div>
        <button type="button" aria-label={previous} aria-controls={id} aria-disabled={ends.start} onClick={() => { if (!ends.start) move('ArrowLeft'); }}><ArrowLeft size={20} aria-hidden="true" /></button>
        <button type="button" aria-label={next} aria-controls={id} aria-disabled={ends.end} onClick={() => { if (!ends.end) move('ArrowRight'); }}><ArrowRight size={20} aria-hidden="true" /></button>
      </div>
    </div>
    <ol ref={track} className="company-milestones" id={id} aria-labelledby={id + '-title'} tabIndex={0} onScroll={measure} onKeyDown={event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      move(event.key);
    }}>
      {cards.map((item, index) => <li key={item.year + '-' + index}>
        <span className="company-year">{item.year}</span>
        <img src={resolveMediaUrl(item.imageUrl)} alt="" loading="lazy" decoding="async" width="480" height="320" />
        <h3>{item.title}</h3><p>{item.summary}</p>
      </li>)}
    </ol>
  </div>;
}

export function CompanySection({ block: source, isEditor = false }) {
  const { lang, navigateTo } = useApp();
  const block = localizeCompanyBlock(source, lang), w = words[lang] || words.ru;
  const section = block.companySection;
  const link = (href, label, primary = false) => <a className={`btn btn-${primary ? 'primary' : 'outline'}`} href={href.startsWith('/') ? resolveMediaUrl(href.slice(1)) : href} onClick={e => {
    if (isEditor) { e.preventDefault(); return; }
    if (href.startsWith('#')) { e.preventDefault(); document.getElementById(href.slice(1))?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' }); return; }
    if (href.startsWith('/') && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) { e.preventDefault(); navigateTo(href.slice(1)); }
  }}><span>{label}</span><ArrowUpRight size={18}/></a>;
  const labels = { ru: { SCALE: 'МАСШТАБ', HISTORY: 'НАША ИСТОРИЯ', PRODUCTION: 'ПРОИЗВОДСТВО', 'PRODUCTS & CARE': 'КОЛЛЕКЦИИ И СЕРВИС', GEOGRAPHY: 'ГЕОГРАФИЯ' }, kz: { SCALE: 'АУҚЫМ', HISTORY: 'БІЗДІҢ ТАРИХ', PRODUCTION: 'ӨНДІРІС', 'PRODUCTS & CARE': 'КОЛЛЕКЦИЯЛАР ЖӘНЕ СЕРВИС', GEOGRAPHY: 'ГЕОГРАФИЯ' } };
  const heading = (number, label) => <div className="company-section-heading"><span className="company-kicker">{number} / {labels[lang]?.[label] || label}</span><h2>{block.title}</h2><p>{block.subtitle}</p></div>;
  const actionHref = isSafeActionLink(block.buttonLink) ? block.buttonLink : null;
  return <div className={`company-section company-section--${section}`}>
    {section === 'hero' && <div className="company-hero"><div className="company-hero-top"><span className="company-kicker">{lang === 'ru' ? block.badge : lang === 'kz' ? 'LAUTE ТУРАЛЫ' : 'ABOUT LAUTE'}</span><span className="company-edition">1998 — {new Date().getFullYear()}</span></div><div className="company-hero-copy"><h1>{block.title}</h1><div><p>{block.subtitle}</p><div className="company-actions">{actionHref && link(actionHref, block.buttonText || w.partner, true)}<a className="company-text-link" href="#company-v2-production" onClick={e => { e.preventDefault(); if (!isEditor) document.getElementById('company-v2-production')?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' }); }}>{w.production}<ArrowDown size={16}/></a></div></div></div>
      <CampaignBanner className="company-collection-banner" title="LAUTE Toncoin"
        image={block.imageUrl && block.imageUrl !== 'images/hero/hero-slide-1.jpg' ? resolveMediaUrl(block.imageUrl) : 'images/campaign/toncoin.webp'}
        filters={{ collection: 'toncoin' }} subtitle="TON101 · TON123" eager disabled={isEditor} />
    </div>}
    {section === 'scale' && <><div className="company-scale-intro">{heading('01', 'SCALE')}</div><div className="company-stats">{block.items?.map((x, i) => <article key={i}><strong>{x.title}</strong><p>{x.desc}</p></article>)}</div><p className="company-data-note">{lang === 'en' ? 'Figures from the LAUTE factory presentation.' : lang === 'kz' ? 'LAUTE зауыт таныстырылымындағы көрсеткіштер.' : 'Показатели из презентации завода LAUTE.'}</p></>}
    {section === 'history' && <>{heading('02', 'HISTORY')}<CompanyMilestones items={block.items} lang={lang} /><div className="company-history-details"><h3>{lang === 'en' ? 'The full story' : lang === 'kz' ? 'Толық тарих' : 'Вся история LAUTE'}</h3><ol className="company-timeline">{block.items?.map((x, i) => <li key={i}><span className="company-year">{x.year}</span><div><h3>{x.title}</h3><p>{x.desc}</p></div></li>)}</ol></div></>}
    {section === 'production' && <>{heading('03', 'PRODUCTION')}<CompanyProduction items={block.items} label={block.title} lang={lang}/></>}
    {section === 'range' && <><div className="company-range-layout"><CompanyMedia imageUrl={block.rangePhoto || 'images/collections/coll-bathroom.jpg'} title={lang === 'en' ? 'Bathroom interior' : lang === 'kz' ? 'Ванна бөлмесінің интерьері' : 'Интерьер ванной комнаты'} lang={lang}><img className="company-range-image" src={resolveMediaUrl(block.rangePhoto || 'images/collections/coll-bathroom.jpg')} alt={lang === 'en' ? 'Bathroom interior' : lang === 'kz' ? 'Ванна бөлмесінің интерьері' : 'Интерьер ванной комнаты'} loading="lazy" decoding="async" width="1200" height="896"/></CompanyMedia><div>{heading('04', 'PRODUCTS & CARE')}<div className="company-actions">{actionHref && link(actionHref, block.buttonText || w.catalog, true)}</div></div></div><section className="company-warranty"><h3 className="company-warranty-heading">{lang === 'en' ? 'Warranty and care' : lang === 'kz' ? 'Кепілдік және күтім' : 'Гарантия и уход'}</h3><div className="company-guarantees">{block.items?.map((x, i) => <article key={i}><h3>{x.title}</h3><p>{x.desc}</p></article>)}</div><div className="company-care"><p>{lang === 'ru' ? block.content?.slice(block.content.indexOf('Гарантия конкретной')) || w.care : w.care}</p><div className="company-actions">{link('/service', w.service)}</div></div></section></>}
    {section === 'geography' && <>{heading('05', 'GEOGRAPHY')}
      <CampaignBanner className="company-collection-banner company-atlas-banner" title="LAUTE Arbitrum"
        image={block.mapPhoto || 'images/campaign/arbitrum.webp?v=8'} filters={{ collection: 'arbitrum' }} subtitle="ARB101 · ARB194-1" disabled={isEditor} />
      <CompanyMap items={block.items} label={w.map} lang={lang}/><details className="company-addresses"><summary>{w.more}</summary><div>{block.items?.map((x, i) => <article key={i}><h3>{x.title}</h3><p>{x.desc}</p>{(x.phone || x.email) && <OfficeLinks data={x}/>}</article>)}</div></details>{actionHref && link(actionHref, block.buttonText || w.contacts)}</>}
    {section === 'inquiry' && <><CompanyInquiry block={block} isEditor={isEditor} w={w}/><details className="company-sources"><summary>{w.source}</summary><a href="https://laute.ltd/company" target="_blank" rel="noopener noreferrer">LAUTE / COMPANY ↗</a><a href="https://laute.ltd/service" target="_blank" rel="noopener noreferrer">SERVICE ↗</a></details></>}
  </div>;
}
