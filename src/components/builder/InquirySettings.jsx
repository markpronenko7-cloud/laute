import React from 'react';
import { REGIONS_CONFIG } from '../../data/regionsData';
import { DEFAULT_INQUIRY_EMAIL, INQUIRY_TYPES } from '../../utils/inquiryRouting';
import { getPublicContacts, getRegionalContacts } from '../../utils/siteContacts';

export function InquirySettings({ content, onChange, onOpen }) {
  const settings = content?.inquiryRouting || {};
  const contacts = getPublicContacts(content);
  const update = values => onChange({ ...content, ...values, hasUnpublishedChanges: true });
  const patchFooter = values => update({ footer: { ...content?.footer, ...values } });
  const patchContact = (key, index, field, value) => patchFooter({
    [key]: contacts[key].map((row, i) => i === index ? { ...row, [field]: value,
      ...(field === 'number' ? { tel: value.replace(/[^+\d]/g, '') } : {}) } : row),
  });
  const patch = (region, type, email) => {
    const next = region === 'default'
      ? { ...settings, defaults: { ...settings.defaults, [type]: email.trim() } }
      : { ...settings, regions: { ...settings.regions, [region]: { ...settings.regions?.[region], [type]: email.trim() } } };
    onChange({ ...content, inquiryRouting: next, hasUnpublishedChanges: true });
  };
  return <div className="admin-view contact-settings">
    <div className="view-header"><div><span className="studio-eyebrow">Сайт / Контакты</span><h2 className="view-title">Контакты и заявки</h2></div></div>
    <p>Изменения ниже начинают работать после «Сохранить» и «Опубликовать» в верхней панели.</p>
    <section className="studio-category-card">
      <h3>Публичные контакты</h3>
      <p>Телефоны и почта в форме партнёра и разделе сервиса. Ссылка для звонка формируется из самого номера.</p>
      {contacts.phones.map((row, index) => <div className="contact-settings-row" key={'phone-' + index}>
        <label className="form-group">Подпись телефона {index + 1}<input value={row.label || ''} onChange={e => patchContact('phones', index, 'label', e.target.value)} /></label>
        <label className="form-group">Телефон {index + 1}<input type="tel" value={row.number || ''} onChange={e => patchContact('phones', index, 'number', e.target.value)} /></label>
      </div>)}
      <button type="button" className="admin-btn admin-btn-outline" onClick={() => patchFooter({ phones: [...contacts.phones, { label: '', number: '', tel: '' }] })}>Добавить телефон</button>
      {contacts.emails.map((row, index) => <div className="contact-settings-row" key={'email-' + index}>
        <label className="form-group">Подпись email {index + 1}<input value={row.label || ''} onChange={e => patchContact('emails', index, 'label', e.target.value)} /></label>
        <label className="form-group">Публичный email {index + 1}<input type="email" value={row.email || ''} onChange={e => patchContact('emails', index, 'email', e.target.value)} /></label>
      </div>)}
      <button type="button" className="admin-btn admin-btn-outline" onClick={() => patchFooter({ emails: [...contacts.emails, { label: '', email: '' }] })}>Добавить email</button>
      <label className="form-group">Email для обращений по персональным данным<input type="email" value={contacts.privacyEmail} onChange={e => patchFooter({ privacyEmail: e.target.value })} /></label>
      <p>Этот адрес используется в согласии на обработку данных в «Где купить». Пустые публичные контакты не показываются.</p>
    </section>
    <h3>Получатели обычных форм</h3>
    <p>Маршрут меняется после публикации. Пока изменения в черновике, заявки отправляются на ранее опубликованный адрес.</p>
    <p>Регион берётся из выбора посетителя. В сервисной анкете используется регион обращения. Пустое поле использует общий адрес своего направления.</p>
    <label className="form-group">Резервный получатель<input type="email" value={settings.fallbackEmail ?? DEFAULT_INQUIRY_EMAIL} onChange={e => update({ inquiryRouting: { ...settings, fallbackEmail: e.target.value } })} /></label>
    <p role="note">Все обращения сохраняются в «Заявках». До подключения Resend формы сотрудничества и обратной связи используют FormSubmit. Каждый новый ящик требует активации по первому письму этого сервиса.</p>
    <div className="studio-category-grid">{[{ id: 'default', names: { ru: 'Общие адреса' } }, ...REGIONS_CONFIG].map(region => <section className="studio-category-card" key={region.id}>
      <h3>{region.names.ru}</h3>
      {Object.entries(INQUIRY_TYPES).map(([type, title]) => <label className="form-group" key={type}>{title}<input type="email" aria-label={`${region.names.ru}: ${title}`} value={(region.id === 'default' ? settings.defaults?.[type] : settings.regions?.[region.id]?.[type]) || ''} placeholder={settings.defaults?.[type] || settings.fallbackEmail || DEFAULT_INQUIRY_EMAIL} onChange={e => patch(region.id, type, e.target.value)} /></label>)}
    </section>)}</div>
    <details className="studio-category-card"><summary>Региональные контакты консультанта</summary>
      <p>Контакты, которые консультант показывает при вопросах о регионе. Они не меняют получателя формы.</p>
      <div className="studio-category-grid">{REGIONS_CONFIG.map(region => {
        const row = getRegionalContacts(content, region.id);
        return <section className="studio-category-card" key={region.id}><h3>{region.names.ru}</h3>
          {Object.entries({ primaryPhone: 'Основной телефон', primaryEmail: 'Основная почта', altEmail: 'Почта сотрудничества', serviceEmail: 'Почта сервиса' }).map(([key, title]) => <label className="form-group" key={key}>{title}<input type={key.includes('Phone') ? 'tel' : 'email'} value={row[key] || ''} onChange={e => update({ regionalContacts: { ...content?.regionalContacts, [region.id]: { ...content?.regionalContacts?.[region.id], [key]: e.target.value } } })} /></label>)}
        </section>;
      })}</div>
    </details>
    <section className="studio-category-card"><h3>Контакты по городам и внутренние очереди</h3>
      <p>В «Где купить» → «Точки и контакты» редактируются все номера и email магазинов и представительств. В «Настройки» → «Получатели» — внутренние адреса уведомлений этого раздела. Они сохраняются отдельно, без выпуска сайта.</p>
      <p>Для заказов используется Resend. Заказ из кабинета направляется менеджеру клиента и на общий адрес заказов. Для каталога работают менеджер территории и региональный или общий адрес заказов. Одинаковые адреса объединяются. Статус почты смотри в «Заявках».</p>
      <div className="buy-admin-buttons">
        <button type="button" className="admin-btn admin-btn-outline" onClick={() => onOpen?.('where-to-buy')}>Открыть точки и получателей</button>
        <button type="button" className="admin-btn admin-btn-outline" onClick={() => onOpen?.('orders')}>Открыть менеджеров заявок</button>
      </div>
    </section>
  </div>;
}
