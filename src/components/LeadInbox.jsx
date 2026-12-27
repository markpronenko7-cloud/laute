import React, { useEffect, useState } from 'react';
import { fetchLeads } from '../services/adminApi';

const fields = {
  name:'Имя', fullName:'ФИО', companyName:'Компания', company:'Компания', inn:'ИНН',
  contactPerson:'Контактное лицо', email:'Email', phone:'Телефон', city:'Город',
  region:'Регион', message:'Сообщение', comment:'Комментарий', business:'Тип бизнеса',
  source:'Форма', contact:'Контакт'
};

export function LeadInbox() {
  const [rows, setRows] = useState([]);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);
  async function load(before) {
    setBusy(true);
    setFailed(false);
    try {
      const {leads} = await fetchLeads(before);
      setRows(old => before ? [...old, ...leads] : leads);
      setMore(leads.length === 50);
    } catch { setFailed(true); }
    finally { setBusy(false); }
  }
  useEffect(() => { load(); }, []);
  return <section className="admin-section-card" style={{marginBottom:20,overflowWrap:'anywhere'}}>
    <h3>Обращения с сайта</h3>
    <p>Сотрудничество и обратная связь. Анкеты по гарантии находятся в разделе «Сервис».</p>
    {busy && <p role="status">Загрузка…</p>}
    {failed && <p role="alert">Не удалось загрузить обращения.</p>}
    {!busy && !failed && !rows.length && <p>Обращений пока нет.</p>}
    {rows.map(row => <details key={row.number}>
      <summary>{new Date(row.created_at).toLocaleString('ru-RU')} · {row.data.name || row.data.contactPerson || row.data.company || 'Обращение'} · {row.data.city}</summary>
      {Object.entries(row.data).filter(([k,v])=>v && !['id','createdAt','inquiryType'].includes(k)).map(([k,v])=>
        <p key={k}><strong>{fields[k] || k}</strong> · {String(v)}</p>)}
      <p>Получатель · {row.recipient} · {row.channel==='queue'?'Статус в журнале почты':'FormSubmit, доставка не проверена'}</p>
    </details>)}
    <button className="admin-btn admin-btn-outline" disabled={busy} onClick={()=>load()}>Обновить обращения</button>
    {more && <button className="admin-btn" disabled={busy} onClick={()=>load(rows.at(-1).created_at)}>Показать ещё</button>}
  </section>;
}
