import { offices, officeCard, findOffice, noVisitors } from '../data/offices';
import { CompanyMap } from '../components/CompanyAtlas';
import '../components/company-page.css';
import { OfficeLinks } from '../components/OfficeLinks';
import { PageText } from '../components/PageText';
import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { BlockRenderer } from '../components/builder/BlockRenderer';
import { getPublishedPage } from '../utils/pagePublication';
import { buyApi, territoryName } from '../services/whereToBuyApi';
import './where-to-buy.css';

export const ContactsPage = () => {
  const { pagesList = [], lang, t, geography } = useApp();
  const ctp = t.contactsPage || {};
  const [points,setPoints] = useState([]);
  const [loadError,setLoadError] = useState(false);
  useEffect(() => {
    let mounted=true;
    const reload=()=>buyApi('contacts',{},null).then(data=>{if(mounted){setPoints(data.points);setLoadError(false);}}).catch(()=>{if(mounted)setLoadError(true);});
    reload();window.addEventListener('focus',reload);window.addEventListener('laute:buy-updated',reload);const timer=setInterval(reload,60000);
    return()=>{mounted=false;clearInterval(timer);window.removeEventListener('focus',reload);window.removeEventListener('laute:buy-updated',reload);};
  },[]);
  const locations = React.useMemo(() => offices.map(office => {
    const point = points.find(p => findOffice(p)?.id === office.id);
    return officeCard({...office,...point?.data},lang);
  }), [points, lang]);
  const contactCards = <section className="container" style={{paddingTop:30,paddingBottom:30}}>
    <h2>{ctp.salesTitle || 'Контакты LAUTE'}</h2>
    <CompanyMap items={locations} lang={lang} label={ctp.salesTitle} initialIndex={0}/>
    {loadError && <p role="alert">{lang==='en'?'Could not load contacts. Please reload the page.':lang==='kz'?'Байланыстар жүктелмеді. Бетті жаңартыңыз.':'Не удалось загрузить контакты. Обнови страницу.'}</p>}
    <div className="buy-stores">{points.map(point => <article key={point.id} className="buy-store">
      <h3>{point.data.names?.[lang] || point.data.name}</h3>
      <p>{territoryName(geography.find(t=>t.id===point.territory_id),lang)} · {({store:{ru:'Магазин',kz:'Дүкен',en:'Store'},office:{ru:'Представительство',kz:'Өкілдік',en:'Representative office'},warehouse:{ru:'Склад',kz:'Қойма',en:'Warehouse'},factory:{ru:'Производство',kz:'Өндіріс',en:'Manufacturing'}})[point.kind]?.[lang]}</p>
      {point.data.address&&<p>{point.data.address}</p>}{findOffice(point) ? <p>{noVisitors[lang]}</p> : point.data.hours&&<p>{point.data.hours}</p>}
      <OfficeLinks data={{...findOffice(point),...point.data}}/>
    </article>)}</div>
  </section>;

  const contactsPage = getPublishedPage(pagesList.find(p => p.slug === 'contacts'), true);
  const rawBlocks = contactsPage?.blocks || [];

  const blocks = rawBlocks.map((block, idx) => {
    if (lang !== 'ru' && idx === 0 && block.type === 'hero') {
      return {
        ...block,
        badge: ctp.badge || block.badge,
        title: ctp.title || block.title,
        subtitle: ctp.subtitle || block.subtitle,
        buttonText: ctp.submitBtn || block.buttonText
      };
    }
    if (lang !== 'ru' && block.type === 'contact_cards') {
      return {
        ...block,
        title: ctp.salesTitle || block.title
      };
    }
    if (lang !== 'ru' && block.type === 'form_lead') {
      return {
        ...block,
        title: ctp.formTitle || block.title,
        subtitle: ctp.formDesc || block.subtitle
      };
    }
    return block;
  });

  return (
    <div className="page-wrapper contacts-page-wrap">
      {blocks.length > 0 ? (
        blocks.map((block, idx) => block.type==='contact_cards' ? <React.Fragment key={block.id || idx}>{contactCards}</React.Fragment> : (
          <BlockRenderer
            key={block.id || idx}
            block={block}
            index={idx}
            totalBlocks={blocks.length}
            isEditor={false}
          />
        ))
      ) : (
        <><div className="container" style={{ padding: '120px 20px 30px', textAlign: 'center' }}>
          <PageText as="h1" route="contacts" field="h1" className="page-title">{ctp.title || 'Контакты завода LAUTE'}</PageText>
          <p style={{ color: 'var(--color-text-secondary)' }}>{ctp.subtitle || 'Загрузка контактных данных...'}</p>
        </div>{contactCards}</>
      )}
    </div>
  );
};

export default ContactsPage;

