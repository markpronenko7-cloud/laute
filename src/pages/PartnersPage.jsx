import SiberiaField from '../components/SiberiaField';
import { usePagePhoto } from '../components/usePagePhoto';
import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUpRight, ChevronDown } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { BlockRenderer } from '../components/builder/BlockRenderer';
import { InquiryFeedback } from '../components/InquiryFeedback';
import { CampaignBanner } from '../components/CampaignBanner';
import { partnership, ROLE_CODES, ROLE_EXPANSIONS } from '../data/partnership';
import { buyApi, buyRoute, territoryName } from '../services/whereToBuyApi';
import { getPublishedPage } from '../utils/pagePublication';
import './partnership.css';

const base = import.meta.env.BASE_URL;

const models = [
  { article: 'ETH103DGQ', collection: 'Ethereum', finish: { ru: 'Матовое золото', kz: 'Күңгірт алтын', en: 'Matte gold' } },
  { article: 'SOL102Y', collection: 'Solana', finish: { ru: 'Графит', kz: 'Графит', en: 'Graphite' } },
  { article: 'TRUMP194', collection: 'Trump', finish: { ru: 'Сатин', kz: 'Сатин', en: 'Satin' } }
];

function ProfitFlow() {
  const flow = useRef(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setVisible(true);
        observer.disconnect();
      }
    }, { threshold: .25 });
    observer.observe(flow.current);
    return () => observer.disconnect();
  }, []);
  return <span ref={flow} className={'partnership-currencies' + (visible ? ' is-visible' : '')} aria-hidden="true">
    {['$', '₸', '€', '₿', '₸', '$', '€', '₿'].map((symbol, index) => <span key={index}>{symbol}</span>)}
  </span>;
}

function Jump({ target = 'partnership-form', children, secondary = false, onClick }) {
  return <a href={'#' + target} className={secondary ? 'partnership-jump partnership-jump-alt' : 'partnership-jump water-cta'} onClick={event => {
    event.preventDefault();
    onClick?.();
    const section = document.getElementById(target);
    section?.focus({ preventScroll: true });
    section?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }}>{children}<ArrowDown size={16} aria-hidden="true" /></a>;
}

function PartnershipForm({ copy, lang, role, setRole }) {
  const { navigateTo, t, country, setCountry, geography, selectedCity, setSelectedCity } = useApp();
  const [status, setStatus] = useState('idle');
  const pending = useRef(false);
  const pendingKey = useRef(null);

  const submit = async event => {
    event.preventDefault();
    if (pending.current) return;
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    const signature = JSON.stringify({fields,country,role});
    if (pendingKey.current?.signature !== signature) pendingKey.current = {signature,key:crypto.randomUUID()};
    pending.current = true;
    setStatus('sending');
    try {
      await buyApi('submit', { country, city: fields.territory || selectedCity, type: 'partnership', channel: 'email', contact: fields.email,
        comment: `${fields.fullName}\n${role}\n${fields.phone}\n${fields.comment || ''}`, language: lang, consent: fields.consent === 'on',
        source: fields.siberia ? 'partnership_page:siberia' : 'partnership_page', idempotency_key: pendingKey.current.key }, null);
      setStatus('success');
    } catch {
      setStatus('error');
    } finally {
      pending.current = false;
    }
  };

  return <section className="partnership-form-wrap" id="partnership-form" tabIndex={-1}>
    <div className="container partnership-split">
      <div>
        <h2>{copy.form}</h2>
        <p>{copy.formText}</p>
        <a className="partnership-catalog-link" href={base + 'contacts'} onClick={event => {
          if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          navigateTo('contacts');
        }}>{t.nav.contacts} <ArrowUpRight size={16} aria-hidden="true" /></a>
      </div>
      <div className="partnership-form-card">
        {status === 'success' ? <p role="status">{copy.success}</p> : <form onSubmit={submit}>
          <fieldset disabled={status === 'sending'}>
            <label>{copy.name}<input className="form-input" name="fullName" autoComplete="name" required maxLength={200} /></label>
            <label>{copy.role}<select className="form-select" required value={role} onChange={event => setRole(event.target.value)}>
              <option value="">{copy.choose}</option>
              {ROLE_CODES.map((code, index) => <option key={code} value={code}>{copy.roles[index][0]} · {code}</option>)}
            </select></label>
            <label>{copy.region}<select className="form-select" required value={country} onChange={event => setCountry(event.target.value)}>
              {geography.filter(t => t.kind === 'country').map(option => <option key={option.id} value={option.id}>{territoryName(option,lang)}</option>)}
            </select></label>
            {country === "RU" && <SiberiaField lang={lang} />}
            <label>{copy.territory}<input className="form-input" name="territory" required value={selectedCity} onChange={e => setSelectedCity(e.target.value)} maxLength={160} /></label>
            <label>{copy.email}<input className="form-input" type="email" name="email" autoComplete="email" required maxLength={250} /></label>
            <label>{copy.phone}<input className="form-input" type="tel" name="phone" autoComplete="tel" required maxLength={50} /></label>
            <label className="partnership-form-wide">{copy.experience}<textarea className="form-input" name="comment" rows={4} maxLength={2500} required={role !== 'RAP'} placeholder={copy.comment} /></label>
            <label className="partnership-form-wide"><span><input type="checkbox" name="consent" required /> {lang === 'en' ? 'I consent to processing my details to handle this enquiry.' : lang === 'kz' ? 'Өтінішті қарау үшін деректерімді өңдеуге келісемін.' : 'Даю согласие на обработку данных для рассмотрения обращения.'}</span></label>
          </fieldset>
          <InquiryFeedback sending={status === 'sending'} error={status === 'error' ? copy.error : ''} />
          <button type="submit" className="partnership-jump water-cta" disabled={status === 'sending'}>{copy.submit}<ArrowUpRight size={16} aria-hidden="true" /></button>
        </form>}
      </div>
    </div>
  </section>;
}

export const PartnersPage = () => {
  const pagePhoto = usePagePhoto('partners');
  const { pagesList = [], lang, products, openProductModal, openAuthModal, country, setCountry, selectedCity, setSelectedCity, navigateTo, routeSearch } = useApp();
  useEffect(() => {
    const params = new URLSearchParams(routeSearch);
    if (params.get('country')) setCountry(params.get('country'));
    if (params.get('city')) setSelectedCity(params.get('city'),params.get('country') || country);
  },[routeSearch]);
  const copy = partnership[lang] || partnership.ru;
  const [expanded, setExpanded] = useState('');
  const [role, setRole] = useState('');
  const published = getPublishedPage(pagesList.find(page => page.slug === 'partners' || page.published?.slug === 'partners'), true);
  const customBlocks = (published?.blocks || []).filter(block => !['blk-part-hero', 'blk-part-features', 'blk-part-form'].includes(block.id));

  return <div className="partnership">
    <header className="partnership-hero">
      <div className="container partnership-hero-layout">
        <div className="partnership-hero-copy">
          <h1>{copy.title}</h1>
          <p>{copy.subtitle}</p>
          <div className="partnership-actions">
            <button className="partnership-jump water-cta" type="button" onClick={() => navigateTo(buyRoute({type:'wholesale',country,city:selectedCity}))}>{lang==='en'?'Request wholesale pricing':lang==='kz'?'Көтерме бағаны сұрау':'Получить оптовый прайс'}</button>
            <Jump target="partnership-roles">{copy.choose}</Jump>
            <Jump secondary>{copy.discuss}</Jump>
          </div>
          <button type="button" className="partnership-account" onClick={openAuthModal}>{copy.account} <ArrowUpRight size={15} aria-hidden="true" /></button>
        </div>
        <CampaignBanner className="partnership-solana" title="LAUTE Solana" image={pagePhoto('solana')}
          filters={{ collection: 'solana' }} subtitle="SOL194" eager>
          <ProfitFlow />
        </CampaignBanner>
      </div>
    </header>

    <section className="partnership-role-wrap" id="partnership-roles" tabIndex={-1}>
      <div className="container partnership-section partnership-split">
        <div>
          <h2>{copy.rolesTitle}</h2>
          <p>{copy.rolesQuestion}</p>
        </div>
        <div className="partnership-role-list">
          {copy.roles.map(([name, tagline, description], index) => {
            const code = ROLE_CODES[index];
            const open = expanded === code;
            return <article className="partnership-role" data-open={open} key={code}>
              <h3><button type="button" aria-expanded={open} aria-controls={'partnership-role-' + code}
                onClick={() => { setExpanded(open ? '' : code); setRole(code); }}>
                <span className="partnership-role-code">{code}</span>
                <span>{name}<small>{tagline}</small></span>
                <ChevronDown size={19} aria-hidden="true" />
              </button></h3>
              <div id={'partnership-role-' + code} hidden={!open} className="partnership-role-details">
                <small lang="en">{ROLE_EXPANSIONS[index]}</small>
                <p>{description}</p>
                <Jump onClick={() => setRole(code)}>{copy.discussRole}</Jump>
              </div>
            </article>;
          })}
        </div>
      </div>
    </section>

    <section className="container partnership-section partnership-split partnership-story">
      <div>
        <h2>{copy.about}</h2>
        {copy.story.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
      </div>
      <figure>
        <img src={pagePhoto('design')} alt="" loading="lazy" />
        <figcaption>{copy.caption}</figcaption>
      </figure>
    </section>

    <section className="container partnership-section partnership-benefits">
      <h2>{copy.benefitsTitle}</h2>
      <ol className="partnership-grid partnership-three">
        {copy.benefits.map((benefit) => <li key={benefit}>
          <p>{benefit}</p>
        </li>)}
      </ol>
    </section>

    <section className="partnership-banner">
      <div className="container partnership-split">
        <div><h2>{copy.banner}</h2><p>{copy.bannerText}</p></div>
        <Jump>{copy.bannerCta}</Jump>
      </div>
    </section>

    <section className="container partnership-section">
      <h2>{copy.showcase}</h2>
      <div className="partnership-grid partnership-three">
        {models.map(({ article, collection, finish }) => {
          const product = products.find(item => item.article === article);
          return <article key={article} className="partnership-product">
            <img src={pagePhoto(article)} alt={'LAUTE ' + collection + ' ' + article} loading="lazy" />
            <div>
              <span className="partnership-eyebrow">{article}</span>
              <h3>LAUTE {collection}</h3>
              <p>{finish[lang] || finish.ru}</p>
              <a href={base + 'catalog?product=' + article} onClick={event => {
                if (!product || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                event.preventDefault();
                openProductModal(product);
              }}>{copy.model} <ArrowUpRight size={16} aria-hidden="true" /></a>
            </div>
          </article>;
        })}
      </div>
      <a className="partnership-catalog-link" href={base + 'catalog'}>{copy.catalog} <ArrowUpRight size={16} aria-hidden="true" /></a>
    </section>

    <section className="container partnership-section">
      <h2>{copy.stagesTitle}</h2>
      <ol className="partnership-grid partnership-stages">
        {copy.stages.map(([title, description], index) => <li key={title}>
          <span className="partnership-eyebrow">{String(index + 1).padStart(2, '0')}</span><h3>{title}</h3><p>{description}</p>
        </li>)}
      </ol>
      <Jump>{copy.firstStep}</Jump>
    </section>

    <PartnershipForm copy={copy} lang={lang} role={role} setRole={setRole} />
    {customBlocks.map((block, index) => <BlockRenderer key={block.id || index} block={block} index={index}
      totalBlocks={customBlocks.length} isEditor={false} />)}
  </div>;
};

export default PartnersPage;
