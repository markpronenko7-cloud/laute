import { useDialogFocus, usePresence, exitProps } from '../usePresence';
import { InquiryFeedback } from '../InquiryFeedback';
import { PARTNER_REGIONS, getPartnerRegion } from '../../data/regionsData';
import React, { useState, useRef, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { X, Send, CheckCircle2 } from 'lucide-react';
import { submitLeadInquiry } from '../../services/adminApi';
import { getPublicContacts, phoneHref } from '../../utils/siteContacts';

export const PartnerModal = () => {
  const { isPartnerModalOpen, closePartnerModal, t, lang, region, siteContent } = useApp();
  const publicContacts = getPublicContacts(siteContent);
  const [isSending, setIsSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const sendingRef = useRef(false);
  const [submitted, setSubmitted] = useState(false);
  const [formData, setFormData] = useState({
    region: getPartnerRegion(region || 'siberia'),
    companyName: '',
    inn: '',
    city: '',
    contactPerson: '',
    phone: '',
    email: '',
    comment: ''
  });

  useEffect(() => {
    if (isPartnerModalOpen && !sendingRef.current) { setSubmitted(false); setSendError(''); setFormData(prev => ({ ...prev, region: getPartnerRegion(region) })); }
  }, [isPartnerModalOpen, region]);

  const panelRef = useDialogFocus(isPartnerModalOpen);
  if (!usePresence(isPartnerModalOpen)) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (sendingRef.current) return;
    sendingRef.current = true;
    setIsSending(true);
    setSendError('');
    try {
      await submitLeadInquiry({
        source: 'partner_modal',
        ...formData
      });
    } catch (err) {
      setSendError(err.message || 'Не удалось отправить заявку. Попробуйте ещё раз.');
      return;
    } finally {
      sendingRef.current = false;
      setIsSending(false);
    }
    setSubmitted(true);

  };

  const modalT = t.modals.partnerModal;

  return (
    <div {...exitProps(isPartnerModalOpen)} className="modal-overlay" onClick={closePartnerModal}>
      <div ref={panelRef} onKeyDown={event=>{ if (event.key === 'Escape') closePartnerModal(); }} className="modal-content" role="dialog" aria-modal="true" aria-label={modalT.title} onClick={(e) => e.stopPropagation()}>
        <button className="modal-close-btn" onClick={closePartnerModal} aria-label={t.modals.close}>
          <X size={20} />
        </button>

        <div className="modal-header">
          <h3 className="modal-title">{modalT.title}</h3>
          <p className="modal-subtitle">{modalT.subtitle}</p>
        </div>

        {submitted ? (
          <div className="modal-alert" style={{ display: 'flex', flexDirection: 'column', gap: '10px', padding: '20px', textAlign: 'center', background: 'rgba(14,165,233,0.08)', border: '1px solid rgba(56,189,248,0.3)', borderRadius: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', color: '#0EA5E9', fontWeight: 600 }}>
              <CheckCircle2 size={22} />
              <span>{modalT.success}</span>
            </div>
            <p style={{ fontSize: '0.82rem', color: '#94A3B8', margin: 0 }}>
              Почтовый сервис принял заявку. Команда LAUTE свяжется с вами.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <InquiryFeedback sending={isSending} error={sendError} />
            <label className="form-group">{lang === 'en' ? 'Request region' : lang === 'kz' ? 'Өтініш өңірі' : 'Регион обращения'}
              <select className="form-select" value={formData.region} onChange={e => setFormData({ ...formData, region: e.target.value })}>
                {PARTNER_REGIONS.map(r => <option key={r.id} value={r.id}>{r.names[lang] || r.names.ru}</option>)}
              </select>
            </label>
            <div className="form-group">
              <label className="form-label">{modalT.companyName} *</label>
              <input
                type="text"
                required
                className="form-input"
                placeholder="ТОО / ООО / ИП"
                value={formData.companyName}
                onChange={(e) => setFormData({ ...formData, companyName: e.target.value })}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
              <div className="form-group">
                <label className="form-label">{modalT.inn}</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="БИН / ИНН"
                  value={formData.inn}
                  onChange={(e) => setFormData({ ...formData, inn: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label">{modalT.city} *</label>
                <input
                  type="text"
                  required
                  className="form-input"
                  placeholder="Алматы, Новосибирск..."
                  value={formData.city}
                  onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">{modalT.contactPerson} *</label>
              <input
                type="text"
                required
                className="form-input"
                value={formData.contactPerson}
                onChange={(e) => setFormData({ ...formData, contactPerson: e.target.value })}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
              <div className="form-group">
                <label className="form-label">{modalT.phone} *</label>
                <input
                  type="tel"
                  required
                  className="form-input"
                  placeholder="+7 (___) ___-__-__"
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label">{modalT.email} *</label>
                <input
                  type="email"
                  required
                  className="form-input"
                  placeholder="partner@company.com"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">{modalT.comment}</label>
              <textarea
                className="form-textarea"
                rows={3}
                placeholder="Смесители оптом, комплектация объекта..."
                value={formData.comment}
                onChange={(e) => setFormData({ ...formData, comment: e.target.value })}
              />
            </div>

            <button type="submit" disabled={isSending} aria-busy={isSending} className="btn btn-primary" style={{ width: '100%', marginTop: '8px' }}>
              <Send size={16} />
              <span>{isSending ? (lang === 'en' ? 'Sending…' : lang === 'kz' ? 'Жіберілуде…' : 'Отправляем…') : (modalT.submit)}</span>
            </button>
          </form>
        )}
        <div className="partner-direct-contacts">
          {lang === 'en' ? 'Direct contacts:' : lang === 'kz' ? 'Тікелей байланыс:' : 'Прямые контакты:'}{' '}
          {[...publicContacts.phones.filter(row => row.number).map((row, index) => <a key={'phone-' + index} href={phoneHref(row.number)}>{row.number}</a>), ...publicContacts.emails.filter(row => row.email).map((row, index) => <a key={'email-' + index} href={'mailto:' + row.email.trim()}>{row.email}</a>)].map((link, index) => <React.Fragment key={link.key}>{index > 0 && ' · '}{link}</React.Fragment>)}
        </div>
      </div>
    </div>
  );
};
