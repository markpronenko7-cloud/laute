import React from 'react';

export default function SiberiaField({ lang, ...props }) {
  return <label style={{display:'flex', alignItems:'center', gap:8}}>
    <input type="checkbox" name="siberia" style={{width:18,height:18}} {...props} />
    {lang === 'en' ? 'Siberia (Tomsk is routed separately)' :
      lang === 'kz' ? 'Сібір (Томск бөлек)' : 'Сибирь (Томск обрабатывается отдельно)'}
  </label>;
}
