import { offices, officeCard, internationalEmail } from '../data/offices';
import { buyApi } from '../services/whereToBuyApi';
import React from 'react';
import { useApp } from '../context/AppContext';
import { getPublishedPage } from '../utils/pagePublication';
import { getCompanyBlocks } from '../data/factoryStory';
import { BlockRenderer } from '../components/builder/BlockRenderer';

export const CompanyPage = () => {
  const { pagesList = [], lang } = useApp();
  const [points, setPoints] = React.useState([]);
  React.useEffect(() => {
    let mounted = true;
    buyApi('contacts', {}, null).then(result => { if (mounted) setPoints(result.points); }).catch(() => {});
    return () => { mounted = false; };
  }, []);
  const page = getPublishedPage(pagesList.find(p => p.slug === 'company' || p.published?.slug === 'company'), true);
  const blocks = React.useMemo(() => getCompanyBlocks(page?.blocks || [],page?.companyPhotos).map(block => {
    if (block.companySection !== 'geography') return block;
    return { ...block, anchor:'company-geography-heading', items:block.items.map(item => {
      const office = offices.find(o => o.title.split(' / ')[0] === item.title.split(' / ')[0]);
      if (!office) return { ...item, email: internationalEmail };
      const point = points.find(p => p.territory_id === office.id && p.data.whatsapp !== undefined);
      return officeCard({...office,...point?.data},lang);
    }) };
  }), [page, points, lang]);
  React.useEffect(() => {
    if (location.hash === '#company-v2-geography') document.getElementById('company-v2-geography')?.scrollIntoView({block:'start',behavior:'instant'});
  }, [page?.id]);
  return <div className="page-wrapper company-page-v2">{blocks.map((block, index) => <BlockRenderer key={block.id || index} block={block} index={index} totalBlocks={blocks.length} resolvePageLinks/>)}</div>;
};
export default CompanyPage;
