import React, { useEffect, useRef, useState } from 'react';
import { mailAdmin } from '../services/adminApi';
import { REGIONS_CONFIG } from '../data/regionsData';
import { isInquiryEmail } from '../utils/inquiryRouting';

const groups = {
  order: 'Корзина каталога', portal: 'Заказы из кабинетов',
  partner: 'Сотрудничество и обратная связь', buy: 'Где купить и оптовые заявки',
  service: 'Сервис и гарантия'
};
const sources = {catalog:'Каталог', portal:'Кабинет', lead:'Форма', buy:'Где купить', warranty:'Сервис', test:'Проверка'};
const statuses = {
  activation_required:'Нужна активация ящика', unconfirmed:'Ответ не получен. Проверьте ящик перед повтором',
  queued:'В очереди', waiting_config:'Ожидает подключения', sending:'Отправляется', retry:'Запланирован повтор',
  failed:'Не отправлено', stopped:'Остановлено', accepted:'Принято почтовым сервисом'
};

export function MailSettings() {
  const [snapshot,setSnapshot] = useState(null);
  const [routes,setRoutes] = useState(null);
  const [busy,setBusy] = useState(false);
  const [notice,setNotice] = useState('');
  const [error,setError] = useState('');
  const [testAddress,setTestAddress] = useState('');
  const pending = useRef(false);

  async function run(action='read',data={}) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await mailAdmin(action,data);
      if (!result?.routes?.main || !Array.isArray(result.jobs)) throw new Error('Почтовые настройки недоступны');
      setSnapshot(result);
      if (!routes || action==='save' || action==='read') {
        setRoutes(result.routes);
        setTestAddress(result.routes.main);
      }
      setNotice(action==='save' ? 'Сохранено. Новые заявки используют эти адреса.' :
        action==='test' || action==='retry' ? 'В очереди · '+result.number+'. Проверьте почту через минуту.' : '');
    } catch (e) {
      setError(e.message || 'Не удалось загрузить почту');
    } finally { pending.current=false; setBusy(false); }
  }
  useEffect(()=>{ run(); },[]);
  const dirty = JSON.stringify(routes)!==JSON.stringify(snapshot?.routes);
  const button = (label,fn,disabled=false,primary=false) =>
    <button type="button" className={'admin-btn '+(primary?'admin-btn-primary':'admin-btn-outline')}
      onClick={fn} disabled={busy || disabled}>{label}</button>;
  if (!routes) return <section className="admin-section-card">
    {busy ? 'Загрузка адресов…' : <><p role="alert">{error}</p>{button('Повторить',()=>run())}</>}
  </section>;
  const saved = snapshot.routes;
  const addresses = [...new Set([saved.main,...(snapshot.territoryEmails || []),...Object.values(saved.defaults),
    ...Object.values(saved.regions).flatMap(row=>Object.values(row))].filter(Boolean))];
  const field = (label,value,update,placeholder='',required=false) =>
    <label key={label} className="form-group">{label}
      <input type="email" autoComplete="off" maxLength={254} required={required} placeholder={placeholder}
        disabled={busy} value={value || ''} onChange={event=>update(event.target.value.trim())}/>
    </label>;
  const fields = region => Object.entries(groups).filter(([id])=>!region || ['partner','order','service'].includes(id))
    .map(([id,label])=>field(label,region ? routes.regions[region]?.[id] : routes.defaults[id],
      value=>setRoutes(region ? {...routes,regions:{...routes.regions,[region]:{...routes.regions[region],[id]:value}}}
        : {...routes,defaults:{...routes.defaults,[id]:value}}),(region && routes.defaults[id]) || routes.main));
  const save = () => {
    const all=[routes.main,...Object.values(routes.defaults),...Object.values(routes.regions).flatMap(row=>Object.values(row))];
    if (!routes.main || all.some(v=>v && !isInquiryEmail(v))) return setError('Проверьте адреса. В каждом поле должен быть один email.');
    run('save',{routes,revision:snapshot.revision});
  };
  return <section className="admin-section-card mail-settings">
    <h3>Куда присылать заявки</h3>
    <p>Адреса территорий меняются в разделе «Заявки». Основной email используется, если нет подходящего правила. Настройки действуют сразу после сохранения и не меняют контакты на сайте.</p>
    {field('Основной email',routes.main,main=>setRoutes({...routes,main}),'name@example.com',true)}
    <details><summary>Отдельные адреса по направлениям</summary>
      <p>Исключение региона имеет приоритет, затем адрес направления, затем правило территории. Заказы кабинетов получает назначенный менеджер.</p>
      <div className="mail-grid">{fields()}</div>
    </details>
    <details><summary>Исключения по регионам</summary>
      <p>Применяются к обычным формам и корзине каталога. Для гарантийных анкет адрес страны задаётся в разделе «Сервис».</p>
      {REGIONS_CONFIG.map(r=><details key={r.id}><summary>{r.names.ru}</summary><div className="mail-grid">{fields(r.id)}</div></details>)}
    </details>
    <div className="mail-actions">
      {button('Сохранить адреса',save,!dirty,true)}
      {dirty && button('Отменить изменения',()=>{setRoutes(saved);setError('');})}
    </div>
    <h4>Проверка доставки</h4>
    <p>При первом письме FormSubmit может запросить активацию. Подтвердите её в ящике получателя и проверьте «Спам». В письмах только номер и ссылка, данные клиента остаются в системе.</p>
    <div className="mail-actions">
      <select aria-label="Адрес проверки" value={testAddress} disabled={busy || dirty} onChange={e=>setTestAddress(e.target.value)}>
        {addresses.map(a=><option key={a}>{a}</option>)}
      </select>
      {button('Отправить проверочное письмо',()=>run('test',{email:testAddress}),dirty)}
      {button('Обновить журнал',()=>run(),dirty)}
    </div>
    {dirty && <p>Сначала сохраните изменения.</p>}
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    <details open={Boolean(notice && snapshot.number)}>
      <summary>Журнал писем · {snapshot.jobs.length}</summary>
      <p>Приём письма сервисом не гарантирует доставку во входящие. Здесь показаны последние 100 уведомлений.</p>
      {snapshot.jobs.map(j=><div key={j.id} className="mail-entry">
        <strong>{sources[j.source]} · {j.number}</strong>
        <span>{new Date(j.created_at).toLocaleString('ru-RU')} · {j.recipient}</span>
        <span>{statuses[j.state] || 'Ошибка отправки '+j.state}</span>
        {(['unconfirmed','failed','activation_required'].includes(j.state) || j.state.startsWith('rejected_')) &&
          button('Повторить отправку',()=>{if(window.confirm('Повторить письмо на '+j.recipient+'? Если оно уже пришло, получится копия.')) run('retry',{id:j.id});},dirty)}
      </div>)}
    </details>
  </section>;
}
