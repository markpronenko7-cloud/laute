import React from 'react';

export function OfficeLinks({ data }) {
  const number = data.phone?.replace(/[^+\d]/g, '');
  return <div style={{display:'grid',gap:6,overflowWrap:'anywhere',marginBlock:12}}>
    {number && <a href={'tel:'+number}>{data.phone}</a>}
    {number && data.whatsapp && <a href={'https://wa.me/'+number.replace(/\D/g,'')} target="_blank" rel="noopener noreferrer">WhatsApp ↗</a>}
    {[data.email,data.extraEmail].filter(Boolean).map(email => <a key={email} href={'mailto:'+email}>{email}</a>)}
  </div>;
}
