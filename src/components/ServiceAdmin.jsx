import { diagnostics } from '../data/serviceDiagnostics';

import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { getAuthToken, logoutAdmin } from '../services/adminApi';
import { serviceApi } from '../services/serviceApi';
import { defaults, fileTypes, languages, local, rules, settingsError, tr } from '../../supabase/functions/laute-service/settings.js';
import './service-admin.css';

const requestTypes = { mixer: 'Смеситель', cabin: 'Запчасть для кабины' };
const statuses = { new: 'Новое', working: 'В работе', closed: 'Закрыто' };
const delivery = { pending: 'В очереди', sending: 'Отправляется', accepted: 'Принято почтовым сервисом',
  delivered: 'Доставлено на почтовый сервер', failed: 'Ошибка доставки', unconfirmed: 'Доставка не подтверждена', manual: 'Ручной повтор' };
const messages = {
  auth: 'Войди в CMS снова.', forbidden: 'Недостаточно прав.', not_found: 'Запись не найдена или недоступна.',
  stale: 'Данные изменились. Обнови раздел перед сохранением.', busy: 'Уведомление уже обрабатывается.',
  settings: 'Проверь настройки', staff: 'Проверь сотрудника и его доступ.', provider: 'Сначала настрой почтовый сервис.',
  decision: 'Укажи рабочее решение перед закрытием заявки.', answer: 'Укажи наличие и цену перед закрытием.',
  keep_countries: 'Существующие страны можно отключать. Их коды сохраняются в реестре.',
  brand_exists: 'Такое название уже закреплено за брендом.', sheet: 'Не удалось прочитать Google Таблицу по ссылке.'
};
const configFields = { fallback: 'резервный email', hours: 'срок первого ответа', countries: 'страны', channels: 'каналы',
  mixer: 'форма смесителя', cabin: 'форма кабины', options: 'причины и решения', mixer_templates: 'вставки {hours} и {channel} в текстах смесителя' };
const labels = { name: 'Имя', store: 'Магазин', date: 'Дата покупки', brand: 'Бренд', model: 'Модель/артикул',
  reason: 'Причина', description: 'Описание', files: 'Вложения', unknownModel: 'Модель неизвестна' };
const kinds = { receipt: 'Чек', product: 'Общий вид изделия', issue: 'Неисправность', part: 'Деталь' };
const langNames = { ru: 'Русский', kz: 'Казахский', en: 'Английский' };
const ruleLabels = { international_phone: 'Номер с кодом страны', wechat_id: 'WeChat ID', max_contact: 'Номер или профиль MAX', email: 'Email' };
const formatDate = value => new Date(value).toLocaleString('ru-RU');
const api = (action, data, binary) => serviceApi(action, data, getAuthToken(), binary);

function useOperation() {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  async function run(task, success) {
    setBusy(true);
    setNotice(null);
    try {
      await task();
      if (success) setNotice({ text: success });
    } catch (e) {
      const field = e.field && (configFields[e.field] || e.field.replace('country:', 'страна ').replace('warranty:', 'ссылка на гарантию для '));
      setNotice({ text: (messages[e.code] || 'Не удалось выполнить операцию.') + (field ? ' — ' + field : ''), failure: true });
    } finally { setBusy(false); }
  }
  return { busy, run, notice };
}

const Notice = ({ notice }) => notice && <p className={notice.failure ? 'service-admin-error' : ''} role={notice.failure ? 'alert' : 'status'}>{notice.text}</p>;
const Button = ({ children, primary, ...props }) => <button type="button" className={'admin-btn ' + (primary ? 'admin-btn-primary' : 'admin-btn-outline')} {...props}>{children}</button>;
const Text = ({ label, multiline = false, ...props }) => <label className="service-admin-field">
  <span>{label}</span>{multiline ? <textarea rows={3} {...props} /> : <input {...props} />}
</label>;
const Check = ({ label, ...props }) => <label className="service-admin-check"><input type="checkbox" {...props} />{label}</label>;
const Select = ({ label, values, placeholder, ...props }) => <label className="service-admin-field">
  <span>{label}</span><select {...props}>
    {placeholder && <option value="">{placeholder}</option>}
    {values.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
  </select>
</label>;
const Translated = ({ label, value, onChange, multiline, lang }) => <Text label={label}
  value={value?.[lang] || ''} maxLength={1500} multiline={multiline} onChange={event => onChange({ ...value, [lang]: event.target.value })} />;

function Countries({ config, change, staff, lang, provider }) {
  const [newCountry, setNewCountry] = useState('');
  const modify = (index, country) => change({ countries: config.countries.map((row, i) => i === index ? country : row) });
  const countryId = newCountry.trim().toUpperCase();
  const canAdd = /^[A-Z]{2}$/.test(countryId) && !config.countries.some(c => c.id === countryId);
  const move = (index, by) => {
    const next = [...config.countries];
    [next[index], next[index+by]] = [next[index+by], next[index]];
    change({ countries: next });
  };
  return <>
    <div className="service-admin-grid">
      <Text label="Резервный email" type="email" value={config.fallback} onChange={e => change({ fallback: e.target.value.trim() })} maxLength={254} />
      <Check label="Принимать онлайн-заявки" checked={config.accepting} onChange={e => change({ accepting: e.target.checked })} disabled={!provider && !config.accepting} />
    </div>
    {!provider && <p>Для включения приёма администратор сервера должен подключить почтовый сервис.</p>}
    <div className="service-admin-grid">
      {config.countries.map((c, i) => {
        const update = patch => modify(i, { ...c, ...patch });
        return <article className="service-admin-card" key={c.id}>
          <div className="service-admin-row"><h3>{local(c.name, lang) || c.id} · {c.id}</h3>
            <Button disabled={i === 0} onClick={() => move(i, -1)} aria-label={'Поднять ' + c.id}>↑</Button>
            <Button disabled={i === config.countries.length - 1} onClick={() => move(i, 1)} aria-label={'Опустить ' + c.id}>↓</Button>
          </div>
          <Translated label="Название" value={c.name} lang={lang} onChange={name => update({ name })} />
          <Check label="Показывать посетителям" checked={c.active} onChange={e => update({ active: e.target.checked })} />
          <Text label="Рабочий email" type="email" value={c.email} onChange={e => update({ email: e.target.value.trim() })} maxLength={254} />
          <Select label="Ответственный" value={c.staff_id} onChange={e => update({ staff_id: e.target.value })}
            values={staff.filter(s => s.active || s.id === c.staff_id).map(s => [s.id,s.name + (s.active ? '' : ' (отключён)')])} placeholder="Не назначен" />
          <Text label="Ссылка на условия гарантии" type="url" value={c.warranty} maxLength={1000} onChange={e => update({ warranty: e.target.value.trim() })} />
          <fieldset><legend>Каналы ответа</legend>{config.channels.map(ch => <Check key={ch.id} label={local(ch.title, lang) || ch.id} checked={c.channels.includes(ch.id)}
            onChange={e => {
              const ids = new Set(c.channels);
              if (e.target.checked) ids.add(ch.id); else ids.delete(ch.id);
              update({ channels: config.channels.filter(channel => ids.has(channel.id)).map(channel => channel.id) });
            }} />)}</fieldset>
        </article>;
      })}
    </div>
    <div className="service-admin-row">
      <Text label="Код новой страны" placeholder="Например, DE" value={newCountry} maxLength={2} onChange={e => setNewCountry(e.target.value)} />
      <Button disabled={!canAdd} onClick={() => {
        change({ countries: [...config.countries, { id: countryId, name: tr(countryId, countryId, countryId),
          active: false, email: '', staff_id: '', warranty: '', channels: [] }] });
        setNewCountry('');
      }}>Добавить страну</Button>
    </div>
  </>;
}

function Channels({ config, change, lang }) {
  const [code, setCode] = useState('');
  const canAdd = /^[a-z][a-z0-9_-]{0,30}$/.test(code) && !config.channels.some(ch => ch.id === code);
  return <>
    <div className="service-admin-grid">{config.channels.map(ch => {
      const update = patch => change({ channels: config.channels.map(row => row.id === ch.id ? { ...row, ...patch } : row) });
      return <article className="service-admin-card" key={ch.id}><h3>{local(ch.title, lang) || ch.id}</h3>
        <Translated label="Название канала" value={ch.title} lang={lang} onChange={title => update({ title })} />
        <Translated label="Подсказка к контакту" value={ch.hint} lang={lang} onChange={hint => update({ hint })} />
        <Select label="Тип поля контакта" values={[['tel','Телефон'],['email','Email'],['text','Текст']]} value={ch.input}
          onChange={e => update({ input: e.target.value })} />
        <Select label="Правило проверки" values={rules.map(r => [r,ruleLabels[r]])} value={ch.rule} onChange={e => update({ rule: e.target.value })} />
      </article>;
    })}</div>
    <div className="service-admin-row">
      <Text label="Код нового канала" value={code} maxLength={31} onChange={e => setCode(e.target.value.toLowerCase().trim())} />
      <Button disabled={!canAdd} onClick={() => {
        change({ channels: [...config.channels, { ...defaults.channels[0], id: code, title: tr(code, code, code) }] });
        setCode('');
      }}>Добавить канал</Button>
    </div>
  </>;
}

function OptionEditor({ title, options, lang, onChange }) {
  return <section className="service-admin-card"><h4>{title}</h4>
    {options.map(o => {
      const update = patch => onChange(options.map(row => row.id === o.id ? { ...row, ...patch } : row));
      return <div key={o.id} className="service-admin-row">
        <Translated label={o.id} value={o.label} lang={lang} onChange={label => update({ label })} />
        <Check label="Включено" checked={o.active} onChange={e => update({ active: e.target.checked })} />
      </div>;
    })}
    <Button onClick={() => onChange([...options, { id: 'o-' + crypto.randomUUID(), label: tr('', '', ''), active: true }])} disabled={options.length >= 60}>Добавить вариант</Button>
  </section>;
}

function Forms({ config, change, lang }) {
  const [type, setType] = useState('mixer');
  const form = config.forms[type];
  const update = patch => change({ forms: { ...config.forms, [type]: { ...form, ...patch } } });
  const updateFiles = patch => update({ files: { ...form.files, ...patch } });
  return <>
    <Select label="Тип формы" value={type} onChange={e => setType(e.target.value)} values={Object.entries(requestTypes)} />
    {type === 'mixer' && <Text label="Часы до первого ответа в рабочие дни" type="number" min="1" max="720" value={config.hours} onChange={e => change({ hours: Number(e.target.value) })} />}
    <Translated label={type === 'mixer' ? 'Текст над формой · вставка {hours}' : 'Инструкция по монтажу'} value={form.intro} lang={lang} multiline onChange={intro => update({ intro })} />
    <Translated label="Кнопка отправки" value={form.submit} lang={lang} onChange={submit => update({ submit })} />
    <Translated label={type === 'mixer' ? 'Подтверждение · вставки {hours} и {channel}' : 'Подтверждение'} value={form.success} lang={lang} multiline onChange={success => update({ success })} />
    <div className="service-admin-grid">{form.fields.map(f => {
      const fieldChange = patch => update({ fields: form.fields.map(row => row.id === f.id ? { ...row, ...patch } : row) });
      return <article className="service-admin-card" key={f.id}>
        <h4>{labels[f.id]}</h4>
        <Check label="Показывать" checked={f.enabled} onChange={e => fieldChange({ enabled: e.target.checked })} />
        <Check label="Обязательное" checked={f.required} disabled={!f.enabled} onChange={e => fieldChange({ required: e.target.checked })} />
        <Translated label="Подпись" value={f.label} lang={lang} onChange={label => fieldChange({ label })} />
        <Translated label="Подсказка" value={f.hint} lang={lang} onChange={hint => fieldChange({ hint })} />
      </article>;
    })}</div>
    <fieldset className="service-admin-card"><legend>Вложения</legend>
      <div className="service-admin-grid">
        <Text label="Количество файлов" type="number" min="1" max="8" value={form.files.count} onChange={e => updateFiles({ count: Number(e.target.value) })} />
        <Text label="Максимум МБ на файл" type="number" min="1" max="20" value={form.files.mb} onChange={e => updateFiles({ mb: Number(e.target.value) })} />
      </div>
      {Object.entries(fileTypes).map(([id,title]) => <Check key={id} label={title} checked={form.files.types.includes(id)} onChange={e => updateFiles({
        types: e.target.checked ? [...form.files.types,id] : form.files.types.filter(t => t !== id)
      })} />)}
    </fieldset>
    {type === 'mixer' && <div className="service-admin-grid">
      <OptionEditor title="Причины обращения" options={form.reasons} lang={lang} onChange={reasons => update({ reasons })} />
      <OptionEditor title="Рабочие решения" options={form.resolutions} lang={lang} onChange={resolutions => update({ resolutions })} />
    </div>}
  </>;
}

function Staff({ rows, onUpdate }) {
  const { busy, run, notice } = useOperation();
  const [editing, setEditing] = useState(null);
  const [password, setPassword] = useState('');
  const open = row => { setPassword(''); setEditing(row); };
  return <>
    <p>Назначь сотрудника в карточках стран и опубликуй настройки. Сотрудник входит в CMS по личному паролю.</p>
    <Button onClick={() => open({ name: '', active: true })}>Добавить сотрудника</Button>
    <ul className="service-admin-list">{rows.map(row => <li key={row.id}><strong>{row.name}</strong> {row.active ? ' · Доступ активен' : ' · Доступ отключён'}{' '}
      <Button onClick={() => open(row)}>Редактировать</Button></li>)}</ul>
    {editing && <form className="service-admin-card" onSubmit={event => { event.preventDefault(); run(async () => {
      const result = await api('save_staff', editing);
      onUpdate(result.staff);
      setEditing(null);
      setPassword(result.password || '');
    }, 'Сотрудник сохранён.'); }}>
      <Text label="Имя сотрудника" value={editing.name} required maxLength={120} onChange={e => setEditing({ ...editing, name: e.target.value })} />
      <Check label="Доступ активен" checked={editing.active} onChange={e => setEditing({ ...editing, active: e.target.checked })} />
      {editing.id && <Check label="Выдать новый пароль" checked={Boolean(editing.reset)} onChange={e => setEditing({ ...editing, reset: e.target.checked })} />}
      <button className="admin-btn admin-btn-primary" disabled={busy}>Сохранить</button>
    </form>}
    {password && <div className="service-admin-card"><Text label="Личный пароль сотрудника · скопируй сейчас" value={password} readOnly />
      <Button onClick={() => setPassword('')}>Скрыть пароль</Button></div>}
    <Notice notice={notice} />
  </>;
}

function IntakeGuide({ state, navigate }) {
  const { draft, providerConfigured, staff } = state;
  const active = draft.countries.filter(row => row.active);
  const names = test => active.filter(test).map(row => local(row.name, 'ru') || row.id).join(', ');
  const fallback = names(row => !row.email);
  const unassigned = names(row => !row.staff_id);
  const warranty = names(row => !row.warranty);
  const channels = names(row => !row.channels.length);
  const reason = settingsError({ ...draft, accepting: true }, true);
  const checks = [
    !providerConfigured && 'Попросите администратора сервера подключить отправку почты.',
    reason === 'fallback' && 'Укажите действующий резервный email.',
    warranty && 'Добавьте ссылки HTTPS на условия гарантии для стран — ' + warranty + '.',
    channels && 'Выберите каналы ответа для стран — ' + channels + '.',
    draft.countries.some(row => row.staff_id && !staff.some(s => s.active && s.id === row.staff_id)) &&
      'Замените отключённых ответственных или снимите назначение.',
    reason && reason !== 'fallback' && !reason.startsWith('warranty:') && !channels &&
      'Проверьте настройки — ' + (configFields[reason] || reason.replace('country:', 'страна ')) + '.'
  ].filter(Boolean);
  return <section className="service-intake">
    <h3>{state.published.accepting ? 'Настройки приёма' : 'Как открыть приём заявок'}</h3>
    {!state.published.accepting && <p>В опубликованных настройках выключен пункт «Принимать онлайн-заявки».</p>}
    <p>В черновике приём {draft.accepting ? 'включён' : 'выключен'}. Изменения появятся на сайте только после публикации.</p>
    {checks.length > 0 && <ul>{checks.map(item => <li key={item}>{item}</li>)}</ul>}
    {!active.length && <p>Нет видимых стран. Выберите страны, в которых работает сервис.</p>}
    {fallback && <p>Резервный email используется для стран без своего адреса — {fallback}.</p>}
    {unassigned && <p>Доступ к заявкам стран можно назначить сотрудникам. Пока без ответственного — {unassigned}.</p>}
    <p>В разделе «Приём и страны» проверьте адреса и каналы ответа. {draft.accepting ? '' : 'Для открытия отметьте «Принимать онлайн-заявки». '}Перед публикацией выберите «Предпросмотр публикации», сверьте маршруты и нажмите «Опубликовать настройки».</p>
    <div className="service-admin-row">
      <Button primary onClick={() => navigate('countries')}>Настроить приём и маршруты</Button>
      <Button onClick={() => navigate('staff')}>Управление сотрудниками</Button>
      <Button onClick={() => navigate('registry')}>Открыть заявки</Button>
    </div>
  </section>;
}

function IntakeStatus({ accepting }) {
  return <p className="service-intake-status" role="status" data-open={accepting}>
    {accepting ? 'На сайте приём онлайн-заявок открыт' : 'На сайте приём онлайн-заявок закрыт'}
  </p>;
}

function Config({ section, navigate, standalone }) {
  const { busy, run, notice } = useOperation();
  const [state, setState] = useState(null);
  const [lang, setLang] = useState('ru');
  const [preview, setPreview] = useState(false);
  const load = () => run(async () => {
    const next = standalone ? { published: await serviceApi('config_public') } : await api('config');
    if (typeof next.published?.accepting !== 'boolean') throw new Error('status');
    setState(next);
    setPreview(false);
  });
  useEffect(() => { load(); }, []);
  const config = state?.draft;
  const change = patch => { setState({ ...state, draft: { ...config, ...patch } }); setPreview(false); };
  async function save(action) {
    await run(async () => {
      const result = await api(action, { config, revision: state.revision });
      setState(old => ({ ...old, revision: result.revision, published: action === 'publish' ? config : old.published }));
      if (action === 'publish') setPreview(false);
    }, action === 'publish' ? 'Настройки опубликованы.' : 'Черновик сохранён.');
  }
  const status = !state ? notice?.failure ?
    <div role="alert">Не удалось узнать статус приёма. <Button onClick={load}>Повторить загрузку</Button></div> :
    <p role="status">Проверяем статус приёма…</p> :
    <IntakeStatus accepting={state.published.accepting} />;
  if (standalone || section === 'registry') return <>{status}<Registry admin={!standalone} /></>;
  if (section === 'history') return <>{status}<History /></>;
  if (!state) return <>{status}<Notice notice={notice}/></>;
  if (section === 'overview') return <>{status}
    <div className="service-admin-grid">
      <section className="service-admin-card"><h3>Входящие</h3><p>Здесь собраны обращения по гарантии и запчастям. Заказы из корзины находятся в «Заявках».</p>
        <Button primary onClick={()=>navigate('registry')}>Открыть обращения</Button></section>
      <section className="service-admin-card"><h3>Ответственные</h3><p>Активных сотрудников — {state.staff.filter(s=>s.active).length}. {state.providerConfigured?'Почта настроена.':'Отправка почты не подключена.'}</p>
        <Button onClick={()=>navigate('staff')}>Сотрудники</Button></section>
    </div>
    <section className="service-admin-card"><h3>Получатели сервисных обращений</h3>
      {state.published.countries.filter(c=>c.active).map(c=><p key={c.id}><strong>{local(c.name,'ru')}</strong> · {c.email || state.published.fallback || 'Адрес не опубликован'} · {state.staff.find(s=>s.id===c.staff_id)?.name || 'Нет ответственного'}
        {state.draft.countries.find(d=>d.id===c.id)?.email && <small> · В черновике {state.draft.countries.find(d=>d.id===c.id).email}</small>}</p>)}
      <Button onClick={()=>navigate('countries')}>Изменить маршруты</Button>
    </section>
    <section className="service-admin-card"><h3>Диагностика на сайте</h3>
      {Object.entries(diagnostics).map(([id,items])=><details key={id}><summary>{({mixer:'Смеситель',cabin:'Душевая кабина',shower:'Душевая система',sink:'Мойка',bidet:'Гигиенический душ',aerator:'Аэратор'})[id] || id} · {Object.keys(items).length}</summary>
        {Object.values(items).map(item=><p key={item.label.ru}><strong>{item.label.ru}</strong> · {item.cause.ru}</p>)}</details>)}
      <Button onClick={()=>navigate('forms')}>Редактировать формы обращения</Button>
    </section>
    <IntakeGuide state={state} navigate={navigate} /></>;
  if (section === 'staff') return <>{status}<Staff rows={state.staff} onUpdate={row => setState(old => ({
    ...old, staff: [...old.staff.filter(s => s.id !== row.id),row].sort((a,b) => a.name.localeCompare(b.name,'ru'))
  }))} /></>;
  return <>
    <div className="service-admin-row">
      {status}
      <Select label="Язык редактирования" values={Object.entries(langNames)} value={lang} onChange={e => setLang(e.target.value)} />
    </div>
    <fieldset disabled={busy} className="service-admin-editor">
      {section === 'countries' && <Countries config={config} change={change} staff={state.staff} lang={lang} provider={state.providerConfigured} />}
      {section === 'channels' && <Channels config={config} change={change} lang={lang} />}
      {section === 'forms' && <Forms config={config} change={change} lang={lang} />}
    </fieldset>
    <div className="service-admin-row">
      <Button disabled={busy} onClick={() => save('save_draft')}>Сохранить черновик</Button>
      <Button disabled={busy} onClick={() => setPreview(!preview)} aria-expanded={preview}>Предпросмотр публикации</Button>
      <Button disabled={busy} onClick={load}>Обновить из базы</Button>
    </div>
    {preview && <section className="service-admin-card"><h3>Маршруты после публикации</h3>
      <ul className="service-admin-list">{config.countries.map(row => <li key={row.id}>
        <strong>{local(row.name, lang)}</strong>{' — '}{row.active ? row.channels
          .map(id => local(config.channels.find(c => c.id === id)?.title, lang)).join(', ') || 'Нет каналов' : 'Скрыта'}
        {row.active && <><br />{row.email || config.fallback || 'Адрес не задан'}{!row.email && ' · резервный маршрут'}</>}
      </li>)}</ul>
      <p>Приём заявок {config.accepting ? 'будет открыт' : 'будет закрыт'}.</p>
      <Button primary disabled={busy} onClick={() => save('publish')}>Опубликовать настройки</Button>
    </section>}
    <Notice notice={notice} />
  </>;
}

function History() {
  const { run, busy, notice } = useOperation();
  const [entries, setEntries] = useState([]);
  const load = () => run(async () => setEntries((await api('history')).history));
  useEffect(() => { load(); }, []);
  const actions = { save_draft: 'Черновик', publish: 'Публикация', save_staff: 'Сотрудник', save_brand: 'Бренд' };
  return <><Button disabled={busy} onClick={load}>Обновить историю</Button><Notice notice={notice} />
    {entries.map(entry => <details className="service-admin-card" key={entry.id}>
      <summary>{formatDate(entry.changed_at)} · {actions[entry.action] || entry.action} · {entry.actor}</summary>
      <div className="service-admin-grid">
        <div><h4>До изменения</h4><pre>{JSON.stringify(entry.previous, null, 2)}</pre></div>
        <div><h4>После изменения</h4><pre>{JSON.stringify(entry.current, null, 2)}</pre></div>
      </div>
    </details>)}
  </>;
}

function download(id, file) {
  return api('attachment', { id, file: file.id }, true).then(blob => {
    const url = URL.createObjectURL(blob);
    const anchor = Object.assign(document.createElement('a'), { href: url, download: file.name });
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
  });
}

function RequestCard({ row, admin, options, reload, onClose, highlightedFile }) {
  const { busy, run, notice } = useOperation();
  const [status, setStatus] = useState(row.status);
  const [decision, setDecision] = useState(row.resolution?.decision || '');
  const [answer, setAnswer] = useState(row.resolution?.answer || '');
  const decisions = (options.resolutions || []).filter(r => r.active || r.id === row.resolution?.decision);
  if (row.resolution?.selected && !decisions.some(r => r.id === row.resolution.decision)) decisions.push(row.resolution.selected);
  const data = row.snapshot;
  return <article className="service-admin-card service-admin-detail">
    <div className="service-admin-row"><h3>{row.number} · {requestTypes[row.type]}</h3><Button onClick={onClose}>Назад к реестру</Button></div>
    <dl>
      <dt>Время</dt><dd>{formatDate(row.created_at)}</dd>
      <dt>Страна</dt><dd>{local(data.country, 'ru')}</dd>
      <dt>Язык формы</dt><dd>{langNames[data.lang] || data.lang}</dd>
      <dt>Канал ответа</dt><dd>{local(data.channel_title, 'ru')}</dd>
      <dt>Контакт</dt><dd>{data.contact}</dd>
      <dt>Ответственный при регистрации</dt><dd>{data.responsible || 'Не назначен'}</dd>
      {admin && <><dt>Исходный получатель</dt><dd>{data.recipient}</dd></>}
      {data.brand_name && <><dt>Бренд</dt><dd>{data.brand_name}</dd></>}
      {data.reason_title && <><dt>Причина</dt><dd>{local(data.reason_title,'ru')}</dd></>}
      {Object.entries(data.fields || {}).filter(([key]) => !['brand','otherBrand','reason'].includes(key)).map(([key,value]) =>
        <React.Fragment key={key}><dt>{labels[key] || key}</dt><dd>{value === true ? 'Да' : value}</dd></React.Fragment>)}
    </dl>
    <h4>Вложения</h4>
    {row.files.length ? <ul className="service-admin-list">{row.files.map(file => <li key={file.id} className={highlightedFile === file.id ? 'service-highlight' : ''}>
      <Button disabled={busy} onClick={() => run(() => download(row.id, file))}>{file.name}</Button> · {kinds[file.kind]}
    </li>)}</ul> : <p>Вложений нет.</p>}
    <form className="service-admin-editor" onSubmit={event => { event.preventDefault(); run(async () => {
      await api('update_request', { id: row.id, status, decision, answer, updated_at: row.updated_at });
      await reload(row.id);
    }, 'Карточка сохранена.'); }}>
      <Select label="Статус" values={Object.entries(statuses)} value={status} onChange={e => setStatus(e.target.value)} />
      {row.type === 'mixer' && <Select label="Рабочее решение" value={decision} onChange={e => setDecision(e.target.value)} placeholder="Выбрать решение"
        values={decisions.map(r => [r.id,local(r.label,'ru')])} />}
      <Text multiline label={row.type === 'cabin' ? 'Наличие и цена запчасти' : 'Примечание к решению'} value={answer} maxLength={4000} onChange={e => setAnswer(e.target.value)} />
      <button className="admin-btn admin-btn-primary" disabled={busy}>Сохранить карточку</button>
    </form>
    <section>
      <h4>История уведомлений</h4>
      {row.jobs.map(job => <p key={job.id}>{formatDate(job.created_at)} · {delivery[job.state]}{job.address && ' · ' + job.address}{job.fallback && ' · резервный маршрут'}</p>)}
      <ul className="service-admin-list">{row.attempts.map(entry => <li key={entry.id}>
        {formatDate(entry.tried_at)} · {delivery[entry.state] || entry.state}{entry.address && ' · ' + entry.address}{entry.detail && ' · ' + entry.detail}
      </li>)}</ul>
      {admin && <Button disabled={busy || row.jobs.some(job => ['pending','sending','accepted'].includes(job.state))} onClick={() => run(async () => {
        await api('retry', { id: row.id });
        await reload(row.id);
      }, 'Уведомление поставлено в очередь.')}>Повторить отправку</Button>}
    </section>
    <Notice notice={notice} />
  </article>;
}

function Registry({ admin }) {
  const params = new URLSearchParams(location.search);
  const { busy, run, notice } = useOperation();
  const [filters, setFilters] = useState({ country: '', type: '', status: '', brand: '' });
  const [applied, setApplied] = useState(filters);
  const [options, setOptions] = useState({ countries: [], brands: [] });
  const [rows, setRows] = useState([]);
  const [row, setRow] = useState(null);
  const [more, setMore] = useState(false);
  const detail = async id => setRow((await api('detail', { id })).request);
  const load = async (before, selectedFilters = applied) => {
    const result = await api('list', { ...selectedFilters, before });
    setRows(old => before ? [...old, ...result.requests] : result.requests);
    setMore(result.requests.length === 50);
  };
  useEffect(() => {
    run(async () => {
      const [options] = await Promise.all([api('request_options'), load()]);
      setOptions(options);
      if (params.get('service_request')) await detail(params.get('service_request'));
    });
  }, []);
  if (row) return <RequestCard key={row.id} row={row} options={options} admin={admin} reload={detail} highlightedFile={params.get('service_file')}
    onClose={() => { setRow(null); run(() => load()); }} />;
  const selectors = [
    ['country','Страна',options.countries.map(c => [c.id,local(c.name,'ru')])],
    ['type','Тип',Object.entries(requestTypes)], ['status','Статус',Object.entries(statuses)],
    ['brand','Бренд',options.brands.map(b => [b.id,b.name])]
  ];
  return <>
    <form onSubmit={event => {
      event.preventDefault();
      run(async () => { await load(null, filters); setApplied(filters); });
    }} className="service-admin-row">
      {selectors.map(([id,label,values]) => <Select key={id} label={label} values={values} placeholder="Все"
        value={filters[id]} onChange={e => setFilters({ ...filters, [id]: e.target.value })} />)}
      <button className="admin-btn admin-btn-primary" disabled={busy}>Применить фильтры</button>
    </form>
    <Notice notice={notice} />
    {busy && <p role="status">Загружаем обращения…</p>}
    {!busy && !notice?.failure && !rows.length && <p>{Object.values(applied).some(Boolean) ? 'По выбранным фильтрам обращений нет.' : 'Сервисных обращений пока нет. Здесь появятся отправленные анкеты клиентов.'}</p>}
    <ul className="service-admin-list">{rows.map(item => <li key={item.id} className="service-admin-card service-admin-row">
      <Button onClick={() => run(() => detail(item.id))}>{item.number}</Button>
      <span>{formatDate(item.created_at)}</span><strong>{item.country} · {requestTypes[item.type]}</strong>
      {item.brand && <span>{item.brand}</span>}<span>{statuses[item.status]}</span><span>{delivery[item.delivery]}</span>
    </li>)}</ul>
    {more && <Button disabled={busy} onClick={() => run(() => load(rows.at(-1)?.seq))}>Показать ещё</Button>}
  </>;
}

export function CatalogBrands() {
  const { busy, run, notice } = useOperation();
  const [rows, setRows] = useState([]);
  const [brand, setBrand] = useState(null);
  const load = () => run(async () => setRows((await api('brands')).brands));
  useEffect(() => { load(); }, []);
  return <div className="admin-view service-admin">
    <h2>Бренды каталога</h2>
    <Button onClick={() => setBrand({ name: '', mixer_legacy: false })}>Добавить бренд</Button>
    <ul className="service-admin-list">{rows.map(row => <li key={row.id} className="service-admin-row">
      <strong>{row.name}</strong>{(row.mixer_published || row.mixer_legacy) && <span>В сервисе смесителей</span>}
      <Button onClick={() => setBrand(row)}>Редактировать</Button>
    </li>)}</ul>
    {brand && <form className="service-admin-card" onSubmit={event => {
      event.preventDefault();
      run(async () => {
        const result = await api('save_brand', brand);
        setRows(old => [...old.filter(row => row.id !== result.brand.id),result.brand].sort((a,b) => a.name.localeCompare(b.name)));
        setBrand(null);
      }, 'Бренд сохранён.');
    }}>
      <Text label="Название бренда" value={brand.name} required maxLength={100} onChange={e => setBrand({ ...brand, name: e.target.value })} />
      <Check label="Показывать в сервисе смесителей" checked={brand.mixer_legacy} onChange={e => setBrand({ ...brand, mixer_legacy: e.target.checked })} />
      <div className="service-admin-row"><button className="admin-btn admin-btn-primary" disabled={busy}>Сохранить</button>
        <Button onClick={() => setBrand(null)}>Отмена</Button></div>
    </form>}
    <Notice notice={notice} />
  </div>;
}

export function ServiceAdmin({ onPhotos, standalone = false }) {
  const { adminSession, setAdminSession } = useApp();
  const [section, setSection] = useState(() => standalone || new URLSearchParams(location.search).has('service_request') ? 'registry' : 'overview');
  function navigate(id) {
    setSection(id);
    document.querySelector('.admin-main-viewport')?.scrollTo({ top: 0, behavior: 'instant' });
  }
  const tabs = { overview: 'Статус приёма', registry: 'Заявки', countries: 'Приём и страны', channels: 'Каналы', forms: 'Формы', staff: 'Сотрудники', history: 'История' };
  return <div className={'admin-view service-admin' + (standalone ? ' service-admin-standalone' : '')}>
    <div className="service-admin-row"><h2>Первый цифровой сервис</h2>{onPhotos && <button className="admin-btn admin-btn-outline" onClick={onPhotos}>Фотографии страницы</button>}{standalone && <>
      <span>{adminSession?.title}</span>
      <Button onClick={async () => { await logoutAdmin(); setAdminSession(null); }}>Выйти</Button>
    </>}</div>
    {!standalone && <nav aria-label="Разделы сервиса" className="service-admin-row">{Object.entries(tabs).map(([id, label]) =>
      <Button key={id} primary={section === id} aria-pressed={section === id} onClick={() => navigate(id)}>{label}</Button>)}</nav>}
    <Config section={section} navigate={navigate} standalone={standalone} />
  </div>;
}
