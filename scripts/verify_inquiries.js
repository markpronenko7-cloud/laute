import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { readFileSync, statSync } from 'node:fs';
import { REGIONS_CONFIG, PARTNER_REGIONS, getPartnerRegion } from '../src/data/regionsData.js';
import { resolveInquiryRecipient, validateInquiryRouting, DEFAULT_INQUIRY_EMAIL } from '../src/utils/inquiryRouting.js';
import { getCompanyBlocks, COMPANY_BLOCKS, getCompanyMilestones, getVisibleCompanyProcesses, localizeCompanyBlock } from '../src/data/factoryStory.js';
import { getEditableBlocks } from '../src/utils/pagePublication.js';
import { getRegionalCurrency } from '../src/utils/catalogPrice.js';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { getPublicContacts, getRegionalContacts, phoneHref, validateSiteContacts } from '../src/utils/siteContacts.js';
import { getConsultantHelp } from '../src/utils/consultantHelp.js';
import { getOrderEmailRecipient } from '../server/orderEmailRouting.js';

const types = ['partner', 'service', 'order'];
const routing = { defaults: Object.fromEntries(types.map(t => [t, `${t}@example.com`])), regions: Object.fromEntries(REGIONS_CONFIG.map(r => [r.id, Object.fromEntries(types.map(t => [t, `${t}-${r.id}@example.com`]))])) };

test('Адреса: все регионы и направления, общий адрес, пустые поля и неверные email', () => {
  for (const r of REGIONS_CONFIG) for (const t of types) assert.equal(resolveInquiryRecipient(routing,t,r.id),`${t}-${r.id}@example.com`);
  for (const t of types) {
    assert.equal(resolveInquiryRecipient({defaults:routing.defaults},t,'unknown'),`${t}@example.com`);
    assert.equal(resolveInquiryRecipient({regions:{kz:{[t]:''}}},t,'kz'),DEFAULT_INQUIRY_EMAIL);
    assert.throws(() => validateInquiryRouting({regions:{kz:{[t]:'bad@example.com,other@example.com'}}}));
  }
  validateInquiryRouting(routing);
});

test('Контакты: новые значения управляют ссылками и ответами, пустые записи скрываются, ошибки блокируют сохранение', () => {
  const content = { footer: { phones: [{ number: '+7 (999) 123-45-67', tel: '+70000000000' }, { number: '' }], emails: [{ email: 'new@example.com' }], privacyEmail: 'privacy@example.com' },
    regionalContacts: { moscow: { primaryPhone: '+7 (999) 765-43-21', primaryEmail: 'moscow@example.com', altEmail: 'b2b@example.com', serviceEmail: 'service@example.com' } } };
  validateSiteContacts(content);
  assert.equal(phoneHref(getPublicContacts(content).phones[0].number), 'tel:+79991234567');
  assert.deepEqual(getPublicContacts({ footer: { phones: [], emails: [] } }).phones, []);
  assert.equal(getRegionalContacts(content, 'moscow').primaryEmail, 'moscow@example.com');
  assert.match(getConsultantHelp('Контакты сервиса', { region: 'moscow', lang: 'ru', baseUrl: '/', siteContent: content }).text, /service@example.com/);
  assert.match(getConsultantHelp('Условия сотрудничества', { region: 'moscow', lang: 'ru', baseUrl: '/', siteContent: content }).text, /b2b@example.com/);
  for (const patch of [{ phones: [{ number: '123' }] }, { emails: [{ email: 'one@example.com;two@example.com' }] }, { privacyEmail: '' }]) assert.throws(() => validateSiteContacts({ ...content, footer: { ...content.footer, ...patch } }));
  assert.throws(() => validateSiteContacts({ regionalContacts: { moscow: { primaryPhone: 'call me' } } }));
  assert.equal(resolveInquiryRecipient({ fallbackEmail: 'reserve@example.com' }, 'order', 'unknown'), 'reserve@example.com');
  assert.throws(() => validateInquiryRouting({ fallbackEmail: '' }));
  assert.throws(() => validateInquiryRouting({ regions: { other: { order: 'invalid' } } }));
});

test('Партнёрская форма использует опубликованные контакты, сервис начинает с выбора страны', async () => {
  const compiled = await build({ stdin: { contents: "export { ServicePage } from './src/pages/ServicePage.jsx'; export { PartnerModal } from './src/components/modals/PartnerModal.jsx'; export { NativeContentScope } from './src/components/builder/NativeContent.jsx';", resolveDir: process.cwd() }, bundle: true, packages: 'external', write: false, format: 'cjs', platform: 'node', loader: { '.css': 'empty' }, logLevel: 'silent', define: { 'import.meta.env.BASE_URL': '"/laute/"' }, plugins: [{ name: 'contact-context', setup(b) {
    b.onResolve({ filter: /context\/AppContext$/ }, () => ({ path: 'contact-context', namespace: 'test' }));
    b.onLoad({ filter: /.*/, namespace: 'test' }, () => ({ contents: 'export const useApp = () => globalThis.__contactApp;', loader: 'js' }));
  } }] });
  const module = { exports: {} }; new Function('require', 'module', 'exports', compiled.outputFiles[0].text)(createRequire(import.meta.url), module, module.exports);
  const { ServicePage, PartnerModal, NativeContentScope } = module.exports;
  globalThis.__contactApp = { lang: 'ru', region: 'siberia', t: { modals: { partnerModal: {}, close: 'Закрыть' } }, isPartnerModalOpen: true,
    siteContent: { footer: { phones: [{ number: '+7 (999) 123-45-67', tel: '+70000000000' }], emails: [{ email: 'new@example.com' }] }, inquiryRouting: { defaults: { service: 'service@example.com' } } } };
  try {
    for (const Component of [PartnerModal]) {
      const html = renderToStaticMarkup(React.createElement(NativeContentScope.Provider, { value: { edits: { 'servicepage-16': { ru: { text: 'Old phone', link: 'tel:+70000000000' } }, 'servicepage-17': { ru: { text: 'old@example.com', link: 'mailto:old@example.com' } } } } }, React.createElement(Component)));
      assert.match(html, /href="tel:\+79991234567"/); assert.match(html, /href="mailto:new@example.com"/);
      assert.doesNotMatch(html, /href="tel:\+70000000000"|mailto:old@example.com|mailto:opt@laute.ltd/);
    }
    const service = renderToStaticMarkup(React.createElement(ServicePage));
    assert.match(service, /В какой стране вы обращаетесь в сервис/);
    const choices = service.match(/<button\b[^>]*aria-pressed="false"[^>]*>/g) || [];
    assert.equal(choices.filter(tag => tag.includes('service-country') && !tag.includes('disabled')).length, 5);
    assert.equal(choices.filter(tag => tag.includes('service-product') && tag.includes('disabled')).length, 2);
    assert.doesNotMatch(service, /service@example.com|<form|36 часов/);
  } finally { delete globalThis.__contactApp; }
});

test('Node-сервер использует опубликованный маршрут заказа и не подменяет его менеджерским адресом', async () => {
  const originalFetch = globalThis.fetch;
  let status = 200, published = { inquiryRouting: { defaults: { order: 'orders@example.com' }, regions: { kz: { order: 'kz-orders@example.com' } } } };
  globalThis.fetch = async () => new Response(JSON.stringify([{ data: published }]), { status });
  try {
    assert.equal(await getOrderEmailRecipient('kz'), 'kz-orders@example.com');
    published.inquiryRouting.regions.kz.order = 'changed@example.com';
    assert.equal(await getOrderEmailRecipient('kz'), 'changed@example.com');
    assert.equal(await getOrderEmailRecipient('unknown'), 'orders@example.com');
    status = 503; await assert.rejects(getOrderEmailRecipient('kz'));
    status = 200; published.inquiryRouting.defaults.order = 'invalid'; await assert.rejects(getOrderEmailRecipient('unknown'));
  } finally { globalThis.fetch = originalFetch; }
});

test('Заявки: опубликованные настройки управляют реальным запросом отправки, ошибки не создают ложного успеха', async () => {
  const compiled = await build({entryPoints:['src/services/adminApi.js'],bundle:true,packages:'external',write:false,format:'cjs',platform:'node',logLevel:'silent',define:{'import.meta.env.BASE_URL':'"/laute/"'}});
  const module={exports:{}};new Function('require','module','exports',compiled.outputFiles[0].text)(createRequire(import.meta.url),module,module.exports);const api=module.exports;api.setAuthToken('qa-isolated');let storedOrder;
  const cache=new Map([['laute_admin_token','qa-isolated']]);const session=new Map();
  const old={fetch:globalThis.fetch,window:globalThis.window,localStorage:globalThis.localStorage,sessionStorage:globalThis.sessionStorage};
  globalThis.window={location:{href:'https://example.github.io/laute/',hostname:'example.github.io'}};
  globalThis.localStorage={getItem:k=>cache.get(k)??null,setItem:(k,v)=>cache.set(k,v),removeItem:k=>cache.delete(k)};
  globalThis.sessionStorage={getItem:k=>session.get(k)??null,setItem:(k,v)=>session.set(k,v)};
  let published={inquiryRouting:routing},draft={},mailResult={success:'true'},httpStatus=200,networkError=false,contentFailure=false;const sent=[];
  const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json'}});
  globalThis.fetch=async(url,options={})=>{
    if(String(url).includes('/rpc/laute_submit_lead')){
      const {p_data:d}=JSON.parse(options.body);
      const recipient=resolveInquiryRecipient(published.inquiryRouting,/service/i.test(d.source)?'service':'partner',d.region);
      return json({success:!contentFailure,recipient,number:'qa'},contentFailure?503:200);
    }
    if(String(url).includes('/rpc/laute_submit_order_inquiry')){storedOrder=JSON.parse(options.body).p_order;return json({success:true});}
    if(String(url).includes('formsubmit.co/ajax/')){sent.push({recipient:decodeURIComponent(String(url).split('/').at(-1)),body:JSON.parse(options.body)});if(networkError)throw new Error('network');return json(mailResult,httpStatus);}
    if(String(url).includes('/rpc/laute_save_content_draft')){draft={...draft,...JSON.parse(options.body).p_updates};return json({success:true});}
    if(String(url).includes('/rpc/laute_get_admin_data'))return json({draft});
    if(String(url).includes('/rpc/laute_publish_content')){published=structuredClone(draft);return json({success:true});}
    if(String(url).includes('laute_site_content?'))return json([{data:structuredClone(published)}],contentFailure?503:200);
    return json({},404);
  };
  try {
    for(const r of REGIONS_CONFIG){cache.set('laute_region',r.id);
      for(const source of ['partner_modal','company_partner','home_b2b_lead','partner','service_modal','service_page']){
        const type=source.includes('service')?'service':'partner';await api.submitLeadInquiry({source,name:'QA',email:'qa@example.com'});
        assert.equal(sent.at(-1).recipient,`${type}-${r.id}@example.com`);assert.equal(sent.at(-1).body.email,'qa@example.com');assert.match(sent.at(-1).body.message,new RegExp(r.id));
      }
      const currency = getRegionalCurrency(r.id);
      session.clear();
      const { order } = await api.submitCartOrderInquiry({
        customerName: 'QA isolated', contact: 'qa@example.com', city: 'QA city',
        consent: true, currency, items: [{ article: 'QA', title: 'QA', quantity: 2, price: 100 }]
      });
      assert.equal(order.summary.currency, currency);
      assert.equal(storedOrder.customer.region,r.id);
      assert.equal(storedOrder.summary.totalKnownAmount,200);
      assert.equal(storedOrder.emailNotification.status,'queued');
      assert.equal(storedOrder.emailNotification.sent,false);
    }
    const modal = readFileSync(new URL('../src/components/modals/CartModal.jsx', import.meta.url),'utf8');
    assert.doesNotMatch(modal, /Заявка передана почтовому сервису/);
    const rules=[{id:'terr_siberia',managerEmail:'all@example.com',cities:[]},{id:'small',cities:['Томск'],managerEmail:'tomsk@example.com'}];
    assert.equal(api.resolveManagerByCity('деревня Светлая', rules, 'siberia').managerEmail,'all@example.com');
    assert.equal(api.resolveManagerByCity('Томск', rules, 'siberia').managerEmail,'tomsk@example.com');
    assert.equal(api.resolveManagerByCity('Томск', rules, 'kz').managerEmail,'tomsk@example.com');
    assert.equal(api.resolveManagerByCity('деревня Светлая', rules, 'kz').status,'pending_assignment');
    await api.submitLeadInquiry({source:'service_page',regionInquiry:'almaty'});assert.equal(sent.at(-1).recipient,'service-almaty@example.com');
    for (const r of PARTNER_REGIONS) {
      await api.submitLeadInquiry({source:'company_partner',region:r.id,city:'QA city'});
      assert.equal(sent.at(-1).recipient, r.id === 'other' ? 'partner@example.com' : `partner-${r.id}@example.com`);
      assert.match(sent.at(-1).body.message,/QA city/);
      assert.match(sent.at(-1).body.message,new RegExp(r.id));
    }
    const sentBefore=sent.length;contentFailure=true;await assert.rejects(api.submitLeadInquiry({source:'service_page'}));assert.equal(sent.length,sentBefore);contentFailure=false;
    for(const response of [{success:false,message:'Please activate your email'},{success:'false'},{}]){
      mailResult=response;
      const saved=await api.submitLeadInquiry({source:'partner_modal'});
      assert.equal(saved.success,true);
      assert.equal(saved.emailAccepted,false);
      assert.ok(saved.emailError);
    }
    networkError=true;
    assert.equal((await api.submitLeadInquiry({source:'service_modal'})).emailAccepted,false);
    networkError=false;mailResult={success:true};httpStatus=500;
    assert.equal((await api.submitLeadInquiry({source:'partner_modal'})).emailAccepted,false);
    httpStatus=200;
    await api.saveSiteContentDraft({inquiryRouting:{defaults:{partner:'updated@example.com'}}});
    assert.equal(resolveInquiryRecipient((await api.fetchSiteContent(false)).inquiryRouting,'partner','usa'),'partner-usa@example.com');
    assert.equal((await api.fetchSiteContent(true)).inquiryRouting.defaults.partner,'updated@example.com');
    await api.publishSiteContent();await api.submitLeadInquiry({source:'partner_modal'});assert.equal(sent.at(-1).recipient,'updated@example.com');
    const updatedContacts = { phones: [{ number: '+7 (999) 123-45-67', tel: '+70000000000' }], emails: [{ email: 'public@example.com' }], privacyEmail: 'privacy@example.com' };
    await api.saveSiteContentDraft({ ...(await api.fetchSiteContent(true)), footer: updatedContacts });
    assert.equal((await api.fetchSiteContent(false)).footer, undefined);
    assert.deepEqual((await api.fetchSiteContent(true)).footer, updatedContacts);
    await api.publishSiteContent();
    assert.deepEqual((await api.fetchSiteContent(false)).footer, updatedContacts);
    await assert.rejects(api.saveSiteContentDraft({ footer: { phones: [{ number: 'bad phone' }] } }));
    assert.deepEqual((await api.fetchSiteContent(true)).footer, updatedContacts);
    draft.footer.privacyEmail = 'invalid';
    await assert.rejects(api.publishSiteContent());
    assert.equal((await api.fetchSiteContent(false)).footer.privacyEmail, 'privacy@example.com');
    draft.footer.privacyEmail = 'privacy@example.com';
    await assert.rejects(api.saveSiteContentDraft({inquiryRouting:{defaults:{service:'invalid'}}}));
  } finally {Object.assign(globalThis,old);}
});

test('Завод: сохранённые блоки остаются редактируемыми, история не дублируется, прежние блоки сохраняются', () => {
 const story={id:'old-story',type:'text',content:'История завода'};
 const blocks=getCompanyBlocks([{id:'blk-comp-hero',type:'hero'},story,{id:'cta',type:'cta_banner'}]);
 assert.equal(blocks[0].companySection,'hero');assert.equal(blocks.filter(b=>b.type==='factory_history').length,1);assert.equal(blocks.find(b=>b.id==='old-story'),story);
 assert.equal(blocks.some(b=>b.type==='factory_film'),false);
 assert.equal(blocks.find(b=>b.companySection==='hero').buttonLink,'#'+blocks.find(b=>b.companySection==='inquiry').anchor);
 assert.equal(getCompanyBlocks(blocks),blocks);
 const edited=COMPANY_BLOCKS.map(b=>b.companySection==='hero'?{...b,title:'Свой заголовок',isVisible:false}:b);
 assert.equal(getCompanyBlocks(edited),edited);assert.equal(getEditableBlocks({slug:'company',blocks:edited}),edited);
 const legacy={id:'laute-factory-film',type:'factory_film',videoUrl:'media/laute-factory-film.mp4',title:'Старый фильм',isVisible:false};
 const upgraded=getCompanyBlocks([legacy,story]);
 assert.equal(upgraded[0].companySection,'hero');
 assert.equal(upgraded.some(b=>b.type==='factory_film'),false);
 assert.equal(legacy.videoUrl,'media/laute-factory-film.mp4');
 assert.equal(upgraded.filter(b=>b.type==='factory_history').length,1);
 assert.equal(getCompanyBlocks(upgraded),upgraded);
 for(const lang of ['ru','en','kz']) {
   const localized=COMPANY_BLOCKS.map(b=>localizeCompanyBlock(b,lang));
   assert.equal(localized.find(b=>b.companySection==='history').items.length,13);
   assert.equal(localized.find(b=>b.companySection==='production').items.length,10);
   assert.equal(localized.find(b=>b.companySection==='geography').items.length,11);
   assert.equal(localized.find(b=>b.companySection==='inquiry').items.length,12);
   assert.ok(localized.every(b=>b.title&&b.subtitle));
 }
});

test('Завод: миграция реальной штатной страницы убирает фильм и иллюстрации, затем сохраняет правки CMS', () => {
 const source=createRequire(import.meta.url)('../public/data/custom_pages.json').find(page=>page.slug==='company');
 const result=getCompanyBlocks(source.blocks);
 assert.equal(result.some(block=>block.type==='factory_film'),false);
 const gallery=result.find(block=>block.companySection==='production');
 assert.equal(gallery.items.length,10);
 assert.ok(gallery.items.every(item=>item.imageUrl.startsWith('images/factory/processes/') && item.videoUrl.startsWith('media/processes/') && item.videoKind === 'documentary'));
 const edited=result.map(block=>block.companySection==='history'?{...block,title:'История сотрудника',isVisible:false}:block);
 assert.equal(getCompanyBlocks(edited),edited);
 assert.equal(getEditableBlocks({slug:'company',blocks:edited}),edited);
});

test('Производство: миграция штатных иллюстраций сохраняет пользовательские блоки и новые медиа', () => {
 const legacy={id:'company-v2-production',companySection:'production',title:'Заголовок сотрудника',isVisible:false,items:['casting','machining','polishing','inspection','plating','testing'].map(name=>({imageUrl:`images/factory/laute-process-${name}-v2.webp`}))};
 const custom={companySection:'production',items:[{title:'Свой процесс',imageUrl:'images/employee.webp',videoUrl:'media/employee.mp4'}]};
 const other={id:'custom',type:'text',content:'Текст сотрудника'};
 const result=getCompanyBlocks([legacy,custom,other]);
 assert.equal(result[0].title,legacy.title);assert.equal(result[0].isVisible,false);assert.equal(result[0].items.length,10);
 assert.equal(result[1],custom);assert.equal(result[2],other);assert.equal(legacy.items.length,6);assert.equal(getCompanyBlocks(result),result);
 const production=COMPANY_BLOCKS.find(block=>block.companySection==='production');
 assert.equal(new Set(production.items.map(item=>item.videoUrl)).size,10);
 assert.equal(new Set(production.items.map(item=>item.imageUrl)).size,10);
 for (const item of production.items) for (const key of ['imageUrl','posterUrl','videoUrl']) assert.ok(statSync(new URL(`../public/${item[key]}`,import.meta.url)).size > 1000);
});

test('Регионы сотрудничества не ограничивают город заявителя', () => {
 assert.deepEqual(PARTNER_REGIONS.map(r=>r.id), ['siberia','kz','uae','usa','china','other']);
 assert.equal(getPartnerRegion('almaty'),'kz');
 assert.equal(getPartnerRegion('moscow'),'other');
 assert.equal(getPartnerRegion('usa'),'usa');
});

test('Производство: новый монтаж обновляет длительности и кеш только штатных роликов, сохраняя тексты CMS', () => {
 const production=COMPANY_BLOCKS.find(block=>block.companySection==='production');
 const saved={...production,processMediaVersion:1,items:production.items.map((item,index)=>({...item,title:'Текст сотрудника',videoUrl:index===0?'media/custom.mp4':item.videoUrl.split('?')[0],durationLabel:'0:01'}))};
 const [updated]=getCompanyBlocks([saved]);
 assert.equal(updated.processMediaVersion,production.processMediaVersion);assert.equal(updated.items[0].videoUrl,'media/custom.mp4');assert.equal(updated.items[0].durationLabel,'0:01');
 for(let i=1;i<updated.items.length;i++){assert.equal(updated.items[i].title,'Текст сотрудника');assert.equal(updated.items[i].videoUrl,production.items[i].videoUrl);assert.equal(updated.items[i].durationLabel,production.items[i].durationLabel);}
 assert.equal(saved.processMediaVersion,1);assert.equal(getCompanyBlocks([updated])[0],updated);
});

test('Производство: семь генераций заменяют штатные фотокадры версии 2, фотография сотрудника остаётся', () => {
 const production=COMPANY_BLOCKS.find(block=>block.companySection==='production');
 const saved={...production,processMediaVersion:2,items:production.items.map(item=>({...item,imageUrl:`images/factory/processes/${item.processId}.webp`,mediaKind:'documentary',videoUrl:`media/processes/${item.processId}.mp4?cut=2`}))};
 saved.items[0]={...saved.items[0],imageUrl:'images/employee-real.webp',title:'Текст сотрудника'};
 saved.items[1]={...saved.items[1],title:'Обрезка отливок'};
 const [result]=getCompanyBlocks([saved]);
 assert.equal(result.processMediaVersion,production.processMediaVersion);assert.equal(result.items[0].imageUrl,'images/employee-real.webp');assert.equal(result.items[0].mediaKind,'documentary');assert.equal(result.items[0].title,'Текст сотрудника');
 for(let i=1;i<result.items.length;i++){assert.equal(result.items[i].imageUrl,production.items[i].imageUrl);assert.equal(result.items[i].mediaKind,production.items[i].mediaKind);assert.equal(result.items[i].videoKind,'documentary');}
 assert.equal(result.items[1].title,'Работа с литейной формой');assert.equal(result.items[1].translations.en.title,production.items[1].translations.en.title);
 assert.equal(saved.items[1].imageUrl,'images/factory/processes/trimming.webp');assert.equal(saved.processMediaVersion,2);
});

test('Производство: версия 3 получает новый процесс и упаковку без потери редакционных настроек', () => {
 const production = COMPANY_BLOCKS.find(block => block.companySection === 'production');
 const packing = production.items.find(item => item.processId === 'packing');
 const stockPacking = {
  ...packing, title: 'Комплектация и упаковка', videoUrl: 'media/processes/packing.mp4?brand=10',
  imageUrl: 'images/factory/processes/illustrations-v3/packing.webp', posterUrl: 'images/employee-poster.webp',
  translations: { en: { title: 'Employee translation', desc: 'The faucet and accessories are placed into a moulded insert before the box is closed. A dedicated edit follows the packing operation.' } }
 };
 const custom = { processId: 'custom', title: 'Свой процесс', videoUrl: 'media/employee.mp4' };
 const saved = { ...production, processMediaVersion: 3, isVisible: false, subtitle: 'Текст сотрудника', items: [stockPacking, custom] };
 const [updated] = getEditableBlocks({ slug: 'company', blocks: [saved] });
 assert.deepEqual(updated.items.map(item => item.processId), ['steel-finishing', 'packing', 'custom', 'salt-spray', 'lux-bench-test']);
 assert.equal(updated.isVisible, false);
 assert.equal(updated.subtitle, saved.subtitle);
 assert.equal(updated.items[2], custom);
 assert.equal(updated.items[1].videoUrl, packing.videoUrl);
 assert.equal(updated.items[1].imageUrl, packing.imageUrl);
 assert.equal(updated.items[1].posterUrl, stockPacking.posterUrl);
 assert.equal(updated.items[1].title, packing.title);
 assert.equal(updated.items[1].translations.en.title, 'Employee translation');
 assert.equal(updated.items[1].translations.en.desc, packing.translations.en.desc);
 assert.equal(getCompanyBlocks([updated])[0], updated);
 const [customPacking] = getCompanyBlocks([{ ...saved, items: [{ ...stockPacking, videoUrl: custom.videoUrl }] }]);
 assert.equal(customPacking.items[1].videoUrl, custom.videoUrl);
 assert.equal(customPacking.items[1].title, stockPacking.title);
});

test('История: лента использует опубликованные даты и сохраняет редакционные версии', () => {
 const history = COMPANY_BLOCKS.find(block => block.companySection === 'history');
 for (const lang of ['ru', 'en', 'kz']) {
  const localized = localizeCompanyBlock(history, lang);
  const original = structuredClone(localized.items);
  const milestones = getCompanyMilestones(localized.items, lang);
  assert.deepEqual(milestones.map(item => item.year), ['1998', '2002', '2003', '2005', '2015', '2025', '2026']);
  assert.ok(milestones.every(item => item.summary && statSync(new URL(`../public/${item.imageUrl}`, import.meta.url)).size > 1000));
  assert.deepEqual(localized.items, original);
 }
 const [custom] = getCompanyMilestones([{ ...history.items[0], desc: 'Правка редактора', imageUrl: 'custom.webp' }]);
 assert.equal(custom.summary, 'Правка редактора');
 assert.equal(custom.imageUrl, 'custom.webp');
});

test('Производство: версия 4 обновляет сталь и скрывает только отвергнутую штатную упаковку', () => {
 const production = COMPANY_BLOCKS.find(block => block.companySection === 'production');
 const steel = production.items.find(item => item.processId === 'steel-finishing');
 const stock = {
  ...steel, videoUrl: 'media/processes/steel-finishing.mp4?edit=11', posterUrl: 'media/editor.webp',
  durationLabel: '0:13', desc: 'Оператор в перчатках подводит корпус смесителя к вращающемуся кругу и вручную обрабатывает поверхность. Рядом в деревянных лотках лежат корпуса.',
  translations: { en: { title: 'Custom title', desc: 'Custom description' } }
 };
 const [updated] = getCompanyBlocks([{ ...production, processMediaVersion: 4, items: production.items.map(item => item === steel ? stock : item) }]);
 const revised = updated.items.find(item => item.processId === 'steel-finishing');
 assert.equal(updated.processMediaVersion, production.processMediaVersion);
 assert.equal(revised.videoUrl, steel.videoUrl);
 assert.equal(revised.durationLabel, '0:24');
 assert.equal(revised.desc, steel.desc);
 assert.equal(revised.posterUrl, stock.posterUrl);
 assert.deepEqual(revised.translations.en, stock.translations.en);
 assert.equal(getVisibleCompanyProcesses(updated.items).length, 9);
 assert.deepEqual(getVisibleCompanyProcesses([{ processId: 'packing', videoUrl: 'media/editor.mp4' }]), [{ processId: 'packing', videoUrl: 'media/editor.mp4' }]);
});

test('Производство: версия 5 добавляет проверки один раз и сохраняет редакционные медиа', () => {
 const customSalt = { processId: 'salt-spray', title: 'Фото сотрудника', videoUrl: 'media/editor.mp4' };
 const saved = { companySection: 'production', processMediaVersion: 5, isVisible: false, items: [customSalt] };
 const [updated] = getCompanyBlocks([saved]);
 assert.deepEqual(updated.items.map(item => item.processId), ['salt-spray', 'lux-bench-test']);
 assert.equal(updated.items[0], customSalt);
 assert.equal(updated.isVisible, false);
 assert.equal(getCompanyBlocks([updated])[0], updated);
});

test('Login retries only a transport failure on the same project alias', async t => {
  const { serviceApi } = await import('../src/services/serviceApi.js');
  const { SUPABASE_CONFIG } = await import('../src/data/platformConfig.js');
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    calls.push(url);
    if (calls.length === 1 || calls.length === 4) throw new TypeError('Failed to fetch');
    return calls.length === 2 ? Response.json({success:true}) : Response.json({error:'credentials'},{status:401});
  });
  assert.equal((await serviceApi('cms_login', {password:'fixture'})).success, true);
  assert.equal(calls[1], SUPABASE_CONFIG.url.replace('.supabase.co','.functions.supabase.co') + '/laute-service');
  await assert.rejects(serviceApi('cms_login', {}), {code:'credentials'});
  await assert.rejects(serviceApi('cms_change', {}), TypeError);
  assert.equal(calls.length, 4);
});
