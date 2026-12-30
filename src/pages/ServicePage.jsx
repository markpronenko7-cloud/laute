
import { usePagePhoto } from '../components/usePagePhoto';
import React, { useEffect, useRef, useState } from 'react';
import { ClipboardList, ArrowDown, ArrowRight, Check, CheckCircle2, ChevronDown, Eye, Info, MapPin, Paperclip, Search, Trash2, Wrench } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { serviceCopy as copy } from '../data/serviceCopy';
import { diagnostics, guideCopy, matchDiagnostic } from '../data/serviceDiagnostics';
import { serviceApi, submitService } from '../services/serviceApi';
import { defaults, fileTypes, local, maxBytes, publicSettings } from '../../supabase/functions/laute-service/settings.js';
import { fieldLimits, format } from '../../supabase/functions/laute-service/validation.js';
import './service.css';

const blank = () => ({ channel: '', contact: '', fields: {}, files: [], key: '' });
const provisional = publicSettings(defaults, []);
const errorCopy = { contact: 'contactError', country: 'countryError', settings: 'stale', upload: 'unavailable', language: 'unavailable', type: 'unavailable' };
const formIsOpen = (type, parts) => type === 'mixer' || (type === 'cabin' && parts);
const products = ['mixer', 'cabin'];
const guidance = [['cause', Search], ['check', Eye], ['help', Wrench]];

// Silhouettes correspond to the six product families in the diagnostic guide.
const productIcons = {
  mixer: 'M8 21V9a5 5 0 0 1 10 0v2h-3V9a2 2 0 0 0-4 0v12M6 21h7M8 15H4v-5M17 14v2',
  cabin: 'M4 20V4h16v16H4Zm0-13h16M12 7v13M9 12v3m6-3v3M6 20v2m12-2v2',
  shower: 'M5 22V6a3 3 0 0 1 3-3h4a3 3 0 0 1 3 3M9 10a6 4 0 0 1 12 0H9Zm2 3v2m4-2v2m4-2v2m-8 3v2m4-2v2m4-2v2',
  sink: 'M2 11h20l-2 4a5 5 0 0 1-4 2H8a5 5 0 0 1-4-2Zm7 6v4h6v-4M10 11V6a2 2 0 0 1 4 0v1',
  bidet: 'M5 8l6 3 2-4-6-3zM11 11l-2 8-3-1 1-9M13 7l2 1m1 3 2 1m0-4 3 1M7 19a3 3 0 0 0 6 0v-3',
  aerator: 'M6 4h12v8l-2 3H8l-2-3zM6 8h12M6 11h12M9 18v2m3-2v3m3-3v2',
};

function ServiceDiagnostics({ lang }) {
  const t = key => local(guideCopy[key] || copy[key], lang);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState('');
  const [answer, setAnswer] = useState({});
  const { symptom, notice, suggested } = answer;
  const product = picked || answer.product;
  const result = diagnostics[product]?.[symptom];
  const feedback = useRef(null);
  const input = useRef(null);
  const show = next => {
    setAnswer(next);
    requestAnimationFrame(() => {
      const area = feedback.current;
      if (!area) return;
      const { top, bottom } = area.getBoundingClientRect();
      const viewport = window.visualViewport;
      const offset = viewport?.offsetTop || 0;
      const height = viewport?.height || window.innerHeight;
      const dock = document.querySelector('.mobile-dock');
      const lower = offset + height - (dock?.offsetHeight ? dock.offsetHeight + 28 : 18);
      const upper = offset + Math.min(110, height * .25);
      // Scroll only as far as necessary, including after a repeat search.
      const distance = Math.min(top - upper, Math.max(0, bottom - lower));
      if (distance) window.scrollBy({ top: distance, behavior: 'instant' });
    });
  };
  const choose = id => {
    setPicked(id);
    if (query.trim() && id) show(matchDiagnostic(query, id));
    else setAnswer({});
  };
  const search = () => {
    if (!query.trim()) input.current?.focus();
    show(matchDiagnostic(query, picked));
  };

  return <details className="service-diagnostics" open>
    <summary>
      <ClipboardList size={28} aria-hidden="true" />
      <span><strong>{t('diagnose')}</strong> {t('selfCheck')}</span>
      <ChevronDown size={20} aria-hidden="true" />
    </summary>
    <div className="service-guide">
      <div className="guide-label">
        <h3>{t('product')}</h3>
        {product && <button type="button" onClick={() => choose('')}>{t('reset')}</button>}
      </div>
      <div className="guide-products" role="group" aria-label={t('product')}>
        {Object.entries(productIcons).map(([id, path]) => <button key={id} type="button" className="service-choice"
          aria-pressed={product === id} onClick={() => choose(id)}>
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={path} />
          </svg>
          {t(id)}
        </button>)}
      </div>
      <div className="guide-query" role="search" aria-label={t('diagnose')}>
        <label htmlFor="guide-query">{product ? t(product) + ' · ' + t('symptom') : t('prompt')}</label>
        <div>
          <input ref={input} id="guide-query" type="text" maxLength={300} autoComplete="off" enterKeyHint="search"
            placeholder={product ? local(Object.values(diagnostics[product])[0].label, lang) : t('example')}
            onKeyDown={event => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault();
                search();
              }
            }}
            value={query} onChange={event => { setQuery(event.target.value); setAnswer({}); }} />
          <button type="button" onClick={search}>{t('find')} <ArrowRight size={17}/></button>
        </div>
        <small>{t('local')}</small>
      </div>
      <div ref={feedback} role="status" aria-atomic="true">
        {notice && <div className="guide-notice" data-kind={notice}>
          {t(answer.hint || (!product && notice === 'clarify' ? 'choose' : notice))}
          {suggested && <button type="button" onClick={() => choose(suggested)}>{t('use')} · {t(suggested)}</button>}
        </div>}
        {product === 'cabin' && <p className="service-glass"><Info size={18} aria-hidden="true" />{t('glass')}</p>}
        {result && <>
          <h3>{t(product)} · {local(result.label, lang)}</h3>
          <dl className="service-guidance">
            {guidance.map(([id, Icon]) => <div key={id}>
              <dt><Icon size={18} aria-hidden="true" />{t(id)}</dt>
              <dd>{local(result[id], lang)}</dd>
            </div>)}
          </dl>
        </>}
      </div>
      {product && notice !== 'danger' && <div className="service-options" role="group" aria-label={t('symptom')}>
        {Object.entries(diagnostics[product]).map(([id, item]) =>
          <button key={id} type="button" className="service-choice service-pill"
            aria-pressed={symptom === id} onClick={() => show({ product, symptom:id })}>{local(item.label, lang)}</button>)}
      </div>}
    </div>
  </details>;
}

export function ServicePage() {
  const pagePhoto = usePagePhoto('service');
  const { lang } = useApp();
  const t = key => local(copy[key], lang);
  const [config, setConfig] = useState(provisional);
  const [country, setCountry] = useState('');
  const [type, setType] = useState('');
  const [parts, setParts] = useState(false);
  const [drafts, setDrafts] = useState({ mixer: blank(), cabin: blank() });
  const [pending, setPending] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const [confirmation, setConfirmation] = useState(null);
  const busy = useRef(false);
  const request = useRef(0);
  const feedback = useRef(null);
  const panelTitle = useRef(null);
  const partsForm = useRef(null);
  const selected = config.countries.find(row => row.id === country);
  const draft = drafts[type];
  const form = config.forms[type];

  async function load() {
    const attempt = ++request.current;
    setPending(true);
    setLoadError(false);
    try {
      const current = await serviceApi('config_public');
      if (attempt !== request.current) return;
      setConfig(current);
      setDrafts(old => Object.fromEntries(Object.entries(old).map(([id, value]) => {
        if (!value.channel || current.countries.find(c => c.id === country)?.channels.includes(value.channel)) return [id, value];
        return [id, { ...value, channel: '', contact: '' }];
      })));
    } catch {
      if (attempt === request.current) setLoadError(true);
    } finally {
      if (attempt === request.current) setPending(false);
    }
  }

  useEffect(() => {
    load();
    return () => { request.current++; };
  }, []);

  useEffect(() => {
    if (error || confirmation) feedback.current?.focus();
  }, [error, confirmation]);

  useEffect(() => {
    if (type) panelTitle.current?.focus();
  }, [type]);

  useEffect(() => {
    if (parts) partsForm.current?.focus();
  }, [parts]);

  const update = patch => setDrafts(old => ({ ...old, [type]: { ...old[type], ...patch } }));
  const setField = (id, value) => update({ fields: { ...draft.fields, [id]: value } });

  function selectCountry(next) {
    if (busy.current) return;
    if (next === country) return;
    setCountry(next);
    setError(null);
    setConfirmation(null);
    const allowed = config.countries.find(c => c.id === next)?.channels || [];
    setDrafts(old => Object.fromEntries(Object.entries(old).map(([id, row]) =>
      [id, allowed.includes(row.channel) ? row : { ...row, channel: '', contact: '' }])));
  }

  function selectType(next) {
    if (next === type) {
      panelTitle.current?.focus();
      return;
    }
    setType(next);
    setError(null);
    setConfirmation(null);
  }

  function add(event) {
    const incoming = Array.from(event.target.files || []);
    event.target.value = '';
    if (!incoming.length) return;
    const entries = incoming.map(file => ({ id: crypto.randomUUID(), file, kind: type === 'cabin' ? 'part' : draft.fields.unknownModel ? 'product' : 'issue' }));
    const next = [...draft.files, ...entries];
    if (next.length > form.files.count) return setError({ code: 'files_count', field: 'files' });
    if (next.some(({ file }) => file.size > form.files.mb * 1048576) || next.reduce((sum, { file }) => sum + file.size, 0) > maxBytes)
      return setError({ code: 'files_size', field: 'files' });
    if (incoming.some(file => file.type && file.type !== 'application/octet-stream' &&
      !form.files.types.includes(file.type === 'image/heif' ? 'image/heic' : file.type))) return setError({ code: 'files_type', field: 'files' });
    setError(null);
    update({ files: next });
  }

  function reset() {
    update(blank());
    setError(null);
    setConfirmation(null);
  }

  async function submit(event) {
    event.preventDefault();
    if (busy.current || !config.accepting || pending || loadError) return;
    if (!selected?.channels.includes(draft.channel)) return setError({ code: 'channel', field: 'channel' });
    const key = draft.key || crypto.randomUUID();
    update({ key });
    setError(null);
    busy.current = true;
    setSending(true);
    try {
      const result = await submitService({ country, type, lang, channel: draft.channel, contact: draft.contact, key, fields: draft.fields }, draft.files);
      if (!result.number || !result.confirmation) throw new Error('Missing receipt');
      setConfirmation(result);
      update(blank());
    } catch (e) {
      setError({ code: e.code || 'unavailable', field: e.field });
      if (['stale', 'channel', 'country', 'brand', 'reason', 'closed'].includes(e.code)) await load();
    } finally {
      busy.current = false;
      setSending(false);
    }
  }

  function control(field) {
    const { id, hint } = field;
    const values = draft.fields;
    const name = local(field.label, lang);
    const tip = local(hint, lang);
    const hintId = 'service-hint-' + id;
    const canUsePhoto = id === 'model' && form.fields.some(f => f.id === 'files' && f.enabled);
    const unknownModel = canUsePhoto && type === 'mixer' && values.unknownModel;
    const required = field.required && !unknownModel && !(canUsePhoto && type === 'cabin');
    const attributes = {
      id: 'service-' + id, name: id, value: values[id] || '',
      onChange: e => setField(id, e.target.value), required,
      'aria-describedby': tip ? hintId : undefined,
      'aria-invalid': error?.field === id || undefined
    };
    const label = <label htmlFor={'service-' + id}>{name}{required ? ' *' : ''}</label>;
    const options = id === 'brand'
      ? [...config.brands.map(b => ({ id: b.id, label: b.name })), { id: 'other', label: t('other') }]
      : id === 'reason' ? form.reasons?.map(r => ({ id: r.id, label: local(r.label, lang) })) : null;
    if (id === 'files') return <div key={id} className="service-files">
      <label id="service-files-label" htmlFor="service-files">{name}{required ? ' *' : ''}</label>
      <small id="service-file-limits">{t('fileLimits').replace('{count}', form.files.count).replace('{mb}', form.files.mb)
        .replace('{types}', form.files.types.map(mime => fileTypes[mime]).join(', '))}</small>
      {tip && <small id={hintId}>{tip}</small>}
      <label className="service-upload">
        <Paperclip size={18} aria-hidden="true" />
        <span id="service-upload-action">{t('addFiles')}</span>
        <input id="service-files" type="file" multiple onChange={add}
          accept={form.files.types.map(mime => mime === 'image/heic' ? 'image/heic,image/heif,.heic,.heif' : mime).join(',')}
          aria-labelledby="service-upload-action service-files-label"
          aria-describedby={tip ? 'service-file-limits ' + hintId : 'service-file-limits'}
          aria-invalid={error?.field === id || undefined} />
      </label>
      {draft.files.length > 0 && <ul>
        {draft.files.map(({ id: fileId, file, kind }) => <li key={fileId}>
          <div className="service-file-name"><Paperclip size={16} aria-hidden="true" /><span>{file.name}</span></div>
          {type === 'mixer' && <select aria-label={t('filePurpose') + ' ' + file.name} value={kind} onChange={event => {
            const next = event.target.value;
            update({ files: draft.files.map(f => f.id === fileId ? { ...f, kind: next } : f) });
          }}>
            <option value="issue">{t('issue')}</option><option value="product">{t('overview')}</option><option value="receipt">{t('receipt')}</option>
          </select>}
          <button type="button" className="service-remove" aria-label={t('remove') + ' ' + file.name} onClick={() => update({ files: draft.files.filter(f => f.id !== fileId) })}>
            <Trash2 size={17} aria-hidden="true" />
          </button>
        </li>)}
      </ul>}
    </div>;

    return <div key={id} className={'service-field ' + (id === 'description' ? 'service-span' : '')}>
      {label}
      {id === 'description' ? <textarea {...attributes} maxLength={fieldLimits[id]} rows={4} /> :
        options ? <select {...attributes}>
          <option value="">{t('select')}</option>
          {options.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select> :
        <input {...attributes} type={id === 'date' ? 'date' : 'text'} maxLength={fieldLimits[id]}
          autoComplete={id === 'name' ? 'name' : undefined}
          disabled={Boolean(unknownModel)} />}
      {tip && <small id={hintId}>{tip}</small>}
      {id === 'brand' && values.brand === 'other' && <label className="service-secondary-field">{t('otherBrand')}
        <input value={values.otherBrand || ''} maxLength={120} onChange={e => setField('otherBrand', e.target.value)} />
      </label>}
      {canUsePhoto && type === 'mixer' &&
        <label className="service-unknown"><input type="checkbox" checked={Boolean(values.unknownModel)}
          onChange={e => setField('unknownModel', e.target.checked)} />{t('unknown')}</label>}
    </div>;
  }

  const channel = selected && config.channels.find(ch => ch.id === draft?.channel && selected.channels.includes(ch.id));
  const channels = selected?.channels.map(id => config.channels.find(ch => ch.id === id)).filter(Boolean);
  const statusText = error && t(errorCopy[error.code] || (copy[error.code] ? error.code : 'unavailable'));
  const errorLabel = error?.field === 'contact' ? t('contact') : error?.field === 'channel' ? t('reply') :
    local(form?.fields.find(field => field.id === error?.field)?.label, lang);
  const conf = confirmation?.confirmation;

  return <div className="service-center page-wrapper">
    <header className="service-hero">
      <div className="container service-hero-inner">
        <div>
          <h1>{t('title')}</h1>
          <p>{t('intro')}</p>
        </div>
        <img data-photo="cover" src={pagePhoto('cover')} alt="" />
      </div>
    </header>
    <div className="container service-content" id="service-form">
      <ServiceDiagnostics lang={lang} />
      <fieldset className="service-step" disabled={sending}>
        <legend>{t('country')}</legend>
        <div className="service-country-grid">
          {config.countries.map(row => (
            <button key={row.id} type="button" className="service-choice service-country" aria-pressed={country === row.id}
              onClick={() => selectCountry(row.id)}>
              {country === row.id && <Check size={16} aria-hidden="true" />}{local(row.name, lang)}
            </button>
          ))}
        </div>
      </fieldset>
      {pending && <p className="service-status" role="status">{t('loading')}</p>}
      {loadError && <div className="service-status" role="status">
        <Info size={20} aria-hidden="true" /><span>{t('loadError')}{' '}
          <button type="button" className="service-link" onClick={load}>{t('tryAgain')}</button>
        </span>
      </div>}
      {!pending && !loadError && !config.accepting && <p className="service-status" role="status">
        <Info size={20} aria-hidden="true" />{t('closed')}
      </p>}
      <fieldset className="service-step" disabled={sending}>
        <legend>{t(selected ? 'product' : 'prepare')}</legend>
        <div className="service-product-grid">
          {products.map(id =>
            <button type="button" key={id} disabled={!selected} className="service-choice service-product" aria-pressed={type === id}
              aria-labelledby={'service-product-' + id} aria-describedby={`service-summary-${id} service-tip-${id}`} onClick={() => selectType(id)}>
              <span className={'service-photo service-photo-' + id}>
                <img data-photo={id} src={pagePhoto(id)} alt="" />
              </span>
              <span className="service-description">
                <strong id={'service-product-' + id}>{t(id)}</strong>
                <span id={'service-summary-' + id}>{t(id + 'Summary')}</span>
              </span>
              <small id={'service-tip-' + id}>{t(id + 'Tip')}</small>
              {selected && <ArrowDown className="service-product-arrow" size={22} aria-hidden="true" />}
            </button>
          )}
        </div>
      </fieldset>
      {selected && form && <section className="service-panel" aria-labelledby="service-panel-title">
        <div className="service-panel-country"><MapPin size={16} aria-hidden="true" />{local(selected.name, lang)}</div>
        <h2 id="service-panel-title" tabIndex={-1} ref={panelTitle}>{t(type)}</h2>
        {type === 'cabin' && <>
          <p>{local(form.intro, lang)}</p>
          {!parts && <button className="service-link service-next" type="button" onClick={() => setParts(true)}>
            {t('parts')}<ArrowDown size={16} aria-hidden="true" />
          </button>}
        </>}
        {type === 'mixer' && <>
          <p>{format(local(form.intro, lang), { hours: config.hours })}</p>
          {selected.warranty ?
            <a className="service-link" href={selected.warranty} target="_blank" rel="noopener noreferrer">{t('warranty')}</a> :
            <details className="service-warranty">
              <summary>{t('warranty')}</summary>
              <p>{t('warrantyPending')}</p>
              <p>{t('warrantyText')}</p>
            </details>}
        </>}
        {formIsOpen(type, parts) && (conf ?
          <div ref={feedback} tabIndex={-1} className="service-success" role="status">
            <CheckCircle2 size={24} aria-hidden="true" />
            <p>{format(local(conf.success, lang), { hours: conf.hours, channel: local(conf.channel, lang) })}</p>
            <strong>{t('number')} {confirmation.number}</strong>
            <button type="button" className="service-link" onClick={reset}>{t('another')}</button>
          </div> :
          <form onSubmit={submit} noValidate className="service-form" aria-busy={sending}
            tabIndex={-1} ref={partsForm} aria-labelledby="service-panel-title">
            <fieldset disabled={sending} className="service-form-fields">
              <div className="service-form-fields service-reply-fields">
                <div className="service-field">
                  <label htmlFor="service-channel">{t('reply')} *</label>
                  <select id="service-channel" value={channel?.id || ''} aria-invalid={error?.field === 'channel' || undefined}
                    required onChange={e => { update({ channel: e.target.value, contact: '' }); setError(null); }}>
                    <option value="">{t('select')}</option>
                    {channels.map(ch => <option value={ch.id} key={ch.id}>{local(ch.title, lang)}</option>)}
                  </select>
                </div>
                {channel && <div className="service-field"><label htmlFor="service-contact">{t('contact')} *</label>
                  <input id="service-contact" type={channel.input} required value={draft.contact} maxLength={254} aria-invalid={error?.field === 'contact' || undefined}
                    aria-describedby="service-contact-hint"
                    autoComplete={channel.input === 'text' ? 'off' : channel.input} onChange={e => update({ contact: e.target.value })} />
                  <small id="service-contact-hint">{local(channel.hint, lang)}</small>
                </div>}
              </div>
              {form.fields.filter(f => f.enabled).map(control)}
            </fieldset>
            {statusText && <div className="service-warning" role="alert" ref={feedback} tabIndex={-1}>
              {errorLabel && <strong>{errorLabel}</strong>}
              <span>{statusText}</span>
              {error.code === 'duplicate_conflict' && <button type="button" className="service-link" onClick={reset}>{t('draft')}</button>}
            </div>}
            <button type="submit" className="btn btn-primary" disabled={sending || pending || loadError || !config.accepting}>
              {sending ? t('sending') : local(form.submit, lang)}<ArrowRight size={17} aria-hidden="true" />
            </button>
          </form>
        )}
      </section>}
    </div>
  </div>;
}
