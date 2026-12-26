import assert from 'node:assert/strict';
import test from 'node:test';
import { researchRegionalMarket } from '../src/ai/actions/marketResearch.js';
import { catalogRoute, collectionKey, searchCatalog, withProductCollection } from '../src/utils/catalogSearch.js';
import { createConsultantCatalog } from '../src/utils/consultantCatalog.js';
import { catalogAnswer } from '../src/utils/catalogAnswer.js';

test('Questions use only catalogue facts, keep the comparison in scope and handle missing evidence', () => {
  const kitchen = {category:'Кухонные смесители',subcategory:'Подключение к фильтру'};
  const items = [
    {...kitchen,article:'AAA101',dimensions:'Длина излива: 224 мм'},
    {...kitchen,article:'AAA101H',dimensions:'Длина излива: 224 мм'},
    {...kitchen,article:'BBB101',dimensions:'Длина излива: 210 мм'},
    {...kitchen,article:'CCC101',subcategory:'Без подключения к фильтру'},
    {article:'DDD101',category:'Смесители для раковины',dimensions:'Вылет излива: 115 мм'},
    {article:'EEE101',category:'Смесители для раковины',dimensions:'Вылет излива: 100 мм'},
  ];
  for (const [lang,question] of [
    ['ru','Какой смеситель подойдёт для кухни с фильтром и почему?'],
    ['en','Which kitchen faucet works with a filter and why?'],
    ['kz','Сүзгісі бар асүйге қандай араластырғыш қолайлы?']
  ]) {
    const answer = catalogAnswer(items,question,lang);
    assert.equal(answer.total,3);
    assert.deepEqual(answer.products.map(p=>p.article),['AAA101','BBB101','AAA101H']);
    assert.match(answer.text,/14/);
  }
  const answer = catalogAnswer(items,'Что выбрать для небольшой раковины?','ru');
  assert.equal(answer.products[0].article,'EEE101');
  const compare = 'Чем отличаются эти модели?';
  assert.match(catalogAnswer(items,compare,'ru',answer.products.map(p=>p.article)).text,/EEE101 · 100 мм.*DDD101 · 115 мм/);
  assert.match(catalogAnswer(items,compare,'ru').text,/два артикула/);
  assert.match(catalogAnswer(items,'Какая гарантия у AAA101?','ru').text,/нет этой характеристики/);
  assert.match(catalogAnswer(items,'Есть ли подключение фильтра у CCC101?','ru').text,/не подтверждено/);
  assert.equal(catalogAnswer(items,'ZZZ1234','ru').products.length,0);
});

const products = [
  { article: 'TRUMP193B-6', collection: 'TRUMP', category: 'Кухонные смесители', color: 'Сатин / бежевый', price: 16000, currency: '₸' },
  { article: 'LINK003BY-5', collection: 'LINK', category: 'Кухонные смесители', color: 'Графит / серый', price: 14000, currency: '₸' },
  { article: 'ARB101', collection: 'ARB', category: 'Смесители для раковины', price: 12000, currency: '₸' },
  { article: 'ARB194-1', collection: 'ARB', category: 'Душевые системы и гарнитуры' },
  { article: 'OLD101', collection: 'ARB', category: 'Смесители для раковины', status: 'СКРЫТ' },
];
const articles = matches => matches.map(product => product.article);

test('Catalog search tolerates pasted SKU spacing, case and dash variants', () => {
  assert.deepEqual(articles(searchCatalog(products, '  trump193b–6  ')), ['TRUMP193B-6']);
});

test('Standard search includes collection names and live CMS aliases even with absent product text', () => {
  assert.deepEqual(articles(searchCatalog(products, 'Arbitrum')), ['ARB101', 'ARB194-1', 'OLD101']);
  assert.equal(collectionKey('LAUTE ARB'), 'arbitrum');
});

test('Smart search recognizes features across the product fields and query languages', () => {
  const naturalQuery = 'Мне нужен бежевый смеситель для кухни';
  assert.deepEqual(searchCatalog(products, naturalQuery), []);
  assert.deepEqual(articles(searchCatalog(products, naturalQuery, 'smart')), ['TRUMP193B-6']);
  assert.deepEqual(articles(searchCatalog(products, 'graphite kitchen mixer', 'smart')), ['LINK003BY-5']);
  assert.deepEqual(searchCatalog(products, 'gold kitchen mixer', 'smart'), []);
});

test('Consultant compares catalog facts and remembers the ordered list for follow-up questions', () => {
  const searchable = products.map(product => product.article === 'LINK003BY-5'
    ? { ...product, specs: 'Картридж: Sedal 35 мм\nГарантийный срок: 7 лет', cityStock: { Алматы: 99 } }
    : product);
  const publicCatalog = createConsultantCatalog({ products: searchable, region: 'kz', lang: 'ru' });
  const comparison = publicCatalog.respond('Сравни TRUMP193B-6 и LINK003BY-5');
  assert.deepEqual(articles(comparison.recommendedProducts), ['TRUMP193B-6', 'LINK003BY-5']);
  assert.match(comparison.text, /16000|16\s000/u);
  const second = publicCatalog.respond('А у второго какой картридж?', comparison.newContext);
  assert.match(second.text, /LINK003BY-5.*Sedal 35 мм/u);
  assert.match(publicCatalog.respond('Какая гарантия у LINK003BY-5?').text, /Гарантийный срок: 7 лет/u);
  assert.match(publicCatalog.respond('Какой картридж у TRUMP193B-6?').text, /значение не указано/u);
  const first = publicCatalog.respond('А первый есть в наличии?', second.newContext);
  assert.deepEqual(articles(first.recommendedProducts), ['TRUMP193B-6']);
  const privateStock = publicCatalog.respond('Есть в наличии LINK003BY-5?');
  assert.match(privateStock.text, /после входа в кабинет партнёра/u);
  assert.doesNotMatch(privateStock.text, /99/u);
  assert.match(publicCatalog.respond('Сколько стоит OLD101?').text, /не найден артикул/u);
});

test('Consultant distinguishes a purchasing hypothesis from sales data and uses authorized account terms', () => {
  const business = createConsultantCatalog({ products, region: 'siberia', lang: 'ru' });
  const trial = business.respond('Что лучше закупить, чтобы хорошо продавалось в Астане?');
  assert.match(trial.text, /пробной закупки.*Астана/u);
  assert.match(trial.text, /Доступных данных о продажах по моделям, сезонности и марже нет/u);
  assert.match(trial.sources[0].url, /^https:\/\/stat\.gov\.kz\//u);
  assert.deepEqual(articles(business.respond('А если только для кухни?', trial.newContext).recommendedProducts).sort(),
    ['LINK003BY-5', 'TRUMP193B-6']);

  const partner = createConsultantCatalog({
    products, region: 'kz', lang: 'ru', activeWarehouseId: 'almaty', regionWarehouseMap: { kz: 'almaty' }, canSeeStock: true,
    partnerPrices: { 'TRUMP193B-6': { price: 12345, currency: 'KZT' } },
    getStockForSku: (sku, warehouse) => ({ warehouseName: warehouse, quantity: sku === 'TRUMP193B-6' ? 0 : null })
  });
  const result = partner.respond('Цена и остаток TRUMP193B-6?');
  assert.match(result.text, /Цена по аккаунту: 12\s345 ₸.*Остаток \(almaty\): 0/u);
  assert.match(partner.respond('Цена и остаток LINK003BY-5?').text, /Цена по запросу/u);
  assert.doesNotMatch(partner.respond('Цена LINK003BY-5?').text, /14\s000/u);
});

test('Catalog routes preserve literal search and combined filters', () => {
  const [, query] = catalogRoute({ collection: 'link', q: 'графит & серый', mode: 'smart' }).split('?');
  assert.deepEqual(Object.fromEntries(new URLSearchParams(query)), { collection: 'link', q: 'графит & серый', mode: 'smart' });
});

test('Market research cites dated evidence, uses local prices and excludes hidden SKUs', () => {
  const results = researchRegionalMarket({ query: 'Рынок: Алматы', region: 'siberia', products, lang: 'ru' });
  assert.deepEqual(articles(results.recommendedProducts), ['ARB101', 'ARB194-1', 'TRUMP193B-6']);
  assert.match(results.marketPrices.ARB101, /₸$/);
  assert.equal(results.marketPrices['ARB194-1'], null);
  assert.match(results.sources[0].url, /^https:\/\/stat\.gov\.kz\//);
  const moscow = researchRegionalMarket({ query: 'А Москва?', context: results.newContext, region: 'almaty', products, lang: 'ru' });
  assert.ok(Object.values(moscow.marketPrices).every(value => value === null));
  assert.equal(researchRegionalMarket({ query: 'Расскажи про картриджи', context: results.newContext, products }), null);
});

test('Smart search handles natural requests, layouts, typos and similar models without guessing SKU digits', () => {
  const items = [...products,
    { article:'BTC103S-2', category:'Кухонные смесители', color:'Чёрный матовый' },
    { article:'SOL101', category:'Смесители для раковины', color:'Матовое золото' },
    { article:'SINK', category:'Кухонные мойки', color:'Чёрный' }];
  const find = (q, reference) => articles(searchCatalog(items,q,'smart',reference));
  for (const query of ['чёрный смеситель для кухни','черный кран для кухин','қара асүй араластырғыш','black kitchen faucet']) {
    assert.deepEqual(find(query),['BTC103S-2']);
  }
  assert.deepEqual(find('мне нужен душ в современном стиле'),['ARB194-1']);
  assert.deepEqual(find('смеситель под золото'),['SOL101']);
  assert.deepEqual(find('cvtcbntkm'),find('смеситель'));
  assert.deepEqual(find('LNIK003BY-5'),['LINK003BY-5']);
  assert.deepEqual(find('LINK003BY-7'),[]);
  assert.deepEqual(find('покажи похожие модели'),[]);
  assert.deepEqual(find('покажи похожие модели','LINK003BY-5').sort(),['BTC103S-2','TRUMP193B-6']);
});

test('Brand priority preserves SKU matches, relevance and the source order', () => {
  const other = {article:'ABC', brand:'ALOUTE', name:'Mixer'};
  const prefix = {article:'ABC1', brand:' laute ', name:'Mixer'};
  const legacy = {article:'Z', name:'Mixer ABC'};
  const items = [other, legacy, prefix];
  assert.deepEqual(searchCatalog(items, ''), [legacy, prefix, other]);
  assert.deepEqual(searchCatalog(items, 'ABC', 'smart'), [prefix, legacy, other]);
  assert.deepEqual(searchCatalog(items, 'Mixer', 'smart'), [legacy, prefix, other]);
  assert.deepEqual(items, [other, legacy, prefix]);
});

test('Regional collections are inferred without overwriting CMS or Excel data', () => {
  const source = { brand: 'ALOUTE', article: 'A60613K-302-6', collection: '' };
  const series = overrides => withProductCollection({ ...source, ...overrides }).collection;
  assert.equal(withProductCollection(source).collection, 'A60');
  assert.equal(source.collection, '');
  assert.equal(series({ article: 'А60813H' }), 'A60');
  assert.equal(series({ article: 'A0101' }), 'A01');
  assert.equal(series({ article: 'AH315Y' }), 'AH');
  assert.equal(series({ brand: 'New', article: 'B7201H' }), 'B72');
  assert.equal(series({ brand: 'New', article: 'NOVA103-6' }), 'NOVA');
  assert.equal(series({ collection: 'Special' }), 'Special');
  assert.equal(series({ collection: 'LAUTE Master Line' }), 'A60');
  assert.equal(series({ article: '123456' }), '');
  assert.equal(series({ article: '' }), '');
});
