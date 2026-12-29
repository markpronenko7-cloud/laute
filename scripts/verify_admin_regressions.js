import { inspectTable, workbookTables } from '../src/utils/priceList.js';
import { linkPhotos } from '../src/utils/priceListPhotos.js';
import { publicationPreview, checkPublished, readRegionalRows, previewRegion, regionalProduct } from '../src/utils/regionalCatalog.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import XLSX from 'xlsx';
import JSZip from 'jszip';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build, transform } from 'esbuild';
import { createRequire } from 'node:module';
import { parseAndValidateExcelFile, applyExcelImport, createCatalogWorkbook, parseStockExcelClient, parseStockQuantity } from '../src/utils/excelManager.js';
import { validateCatalogArchive, uploadCatalogArchiveMedia } from '../src/utils/catalogArchive.js';
import { formatProductDisplay, classifyProductImages } from '../src/utils/imageHelper.js';
import { formatCatalogPrice, getRegionalProductPrice } from '../src/utils/catalogPrice.js';
import { getPublishedPage, getEditableBlocks } from '../src/utils/pagePublication.js';
import { getNavigation, getNavTranslation, getPageSeo, withoutTrumpHero } from '../src/utils/contentSettings.js';
import { CATEGORY_NAMES } from '../src/data/catalogData.js';

const workbook = rows => {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Товары');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
};
test('Региональный импорт распознаёт регион и блокирует смешанные таблицы и общий импорт',async()=>{
  const table=[['Артикул','Регион','Цена'],['A','Алматы','1 250,50']];
  assert.equal(readRegionalRows(table,'Казахстан.xlsx').detected,'kz');
  assert.equal(readRegionalRows([['SKU'],['A']],'price_USA.csv').detected,'usa');
  assert.equal(readRegionalRows([['SKU'],['A']],'file.xlsx','Новосибирск').detected,'siberia');
  assert.throws(()=>readRegionalRows(table,'Сибирь.xlsx'),/разные регионы/);
  const validation=await parseAndValidateExcelFile(workbook(table));
  assert.match(validation.errors[0].message,/каталог региона/);
});

test('Региональные цены, бренды и скрытие не меняют другие витрины',()=>{
  const base={article:'A',brand:'LAUTE',price:50,currency:'RUB',status:'АКТИВЕН'};
  const rows=readRegionalRows([['SKU','Бренд','Цена'],['A','Test','1 250,50'],['C','New',20]]).rows;
  assert.throws(()=>previewRegion([base],rows,'kz'),/категория/);
  Object.assign(rows[1],{name:'Тест',category:'Краны'});
  const changes=previewRegion([base,{...base,article:'B'}],rows,'kz',true);
  assert.equal(changes[1].after.status,'АКТИВЕН');
  assert.equal(changes[2].after.status,'СКРЫТ');
  const p={...base,regionalCatalog:{kz:changes[0].patch}};
  assert.equal(regionalProduct(p,'almaty').price,1250.5);
  assert.equal(regionalProduct(p,'kz').brand,'Test');
  assert.equal(regionalProduct(p,'siberia').price,50);
  assert.equal(regionalProduct(p,'siberia').brand,'LAUTE');
  assert.throws(()=>previewRegion([base],[rows[0],rows[0]],'kz'),/повторный/);
  assert.throws(()=>previewRegion([base],[{...rows[0],currency:'USD'}],'kz'),/KZT/);
});

test('Публикация двух регионов проверяет каждый артикул и не скрывает товары при ошибках',()=>{
  const parsed={rows:[{article:'ONE',name:'Товар',category:'Краны',price:'12.50'}],issues:[]};
  const {batches,added,count}=publicationPreview([],parsed,'both');
  assert.equal(added,1);
  assert.equal(count,1);
  assert.equal(checkPublished([],batches),false);
  const product={article:'ONE',regionalCatalog:{moscow:batches.moscow[0].patch}};
  assert.equal(checkPublished([product],batches),false);
  product.regionalCatalog.siberia={...batches.siberia[0].patch,price:100};
  assert.equal(checkPublished([product],batches),false);
  product.regionalCatalog.siberia=batches.siberia[0].patch;
  assert.equal(checkPublished([product],batches),true);
  const invalid=publicationPreview([{article:'KEEP',status:'АКТИВЕН'}],{...parsed,issues:['нет артикула']},'both',true);
  assert.equal(invalid.hidden,0);
  assert.equal(invalid.count,1);
});

test('Старый прайс — выбирает лист, РРЦ и категории, не путает НСК и МСК',()=>{
  const book=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([['Инструкция'],['Артикул']]),'Введение');
  const row=['Кухонный смеситель','QA-1','хром','',391.226,320,18,'51-100 шт.'];
  const matrix=[[],[],[],[],['Скидка',0],['Название','Артикул','описание','фото','ррц','ваша цена','НСК','МСК'],row,row];
  XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet(matrix),'Aloute');
  const [table]=workbookTables(book);
  assert.equal(table.start,6);
  assert.equal(table.columns.price,4);
  const result=readRegionalRows(table.matrix,'Прайс НСК МСК.xlsx',table.name,{table});
  assert.deepEqual(result.candidates,['siberia','moscow']);
  assert.equal(result.detected,'');
  assert.equal(result.rows.length,1);
  assert.equal(result.rows[0].brand,'ALOUTE');
  assert.equal(result.rows[0].category,'Кухонные смесители');
  assert.equal(result.rows[0].price,'391.23');
  const options=linkPhotos(result.rows,result.duplicates,[1,7,8].map(line=>({line,column:3,file:{}})),3);
  assert.equal(options.photos.get('QA-1').length,2);
  const change=previewRegion([],result.rows,'siberia')[0];
  const base={...change.after,status:'СКРЫТ',regionalCatalog:{siberia:change.patch}};
  assert.equal(previewRegion([base],result.rows,'moscow')[0].after.status,'АКТИВЕН');
  assert.throws(()=>readRegionalRows([...matrix,[...row.slice(0,4),500]],'НСК.xlsx','Aloute'),/разные данные/);
});

test('Выбор столбцов, прайс без заголовков и частичное обновление',()=>{
  const matrix=[['QA-1',199],['QA-2',245]];
  const table=inspectTable(matrix,new Set(['QA-1']));
  const {rows}=readRegionalRows(matrix,'Сибирь.xlsx','Товары',{table});
  const issues=[];
  const changes=previewRegion([{article:'QA-1'},{article:'QA-3'}],rows,'siberia',true,issues);
  assert.equal(issues.length,1);
  assert.equal(changes.length,1);
  assert.equal(changes[0].after.price,199);
  const unknown=[['Код товара','Цена А','Цена Б'],['QA-1',100,200]];
  const manual=inspectTable(unknown);
  assert.throws(()=>readRegionalRows(unknown,'','',{table:manual}),/несколько цен/);
  manual.columns.price=2;
  assert.equal(readRegionalRows(unknown,'','',{table:manual}).rows[0].price,'200');
});

const headings = ['Артикул (SKU) *', 'Название товара *', 'Категория *', 'Цена *'];

test('Публичная цена применяется только в регионе с той же валютой', () => {
  const tenge = { price: 1200, currency: '₸' };
  const rubles = { price: 500, currency: 'RUB' };
  assert.equal(getRegionalProductPrice(tenge, 'siberia'), null);
  assert.equal(getRegionalProductPrice(tenge, 'kz'), 1200);
  assert.equal(getRegionalProductPrice(rubles, 'siberia'), 500);
  assert.equal(getRegionalProductPrice(rubles, 'kz'), null);
  assert.equal(getRegionalProductPrice({ ...tenge, price: 0 }, 'kz'), null);
  assert.equal(formatCatalogPrice(500, 'RUB'), '500 ₽');
  assert.equal(formatCatalogPrice(500, 'KZT'), '500 ₸');
});

test('Устаревшая упаковка не используется как фото товара и как заглушка', () => {
  const photo1 = 'images/cat_laute_brand.jpg';
  const photo2 = 'images/product.jpg';
  for (const imageSlotsExplicit of [true, false]) {
    const product = classifyProductImages({ photo1, photo2, imageSlotsExplicit });
    assert.equal(product.mainPhoto, '/images/product.jpg');
    assert.deepEqual(product.allPhotos, ['/images/product.jpg']);
  }
  assert.equal(classifyProductImages({ boxUrl: 'images/package.jpg' }).mainPhoto, '/laute-logo.png');
});

test('ZIP: публикация карточек, цены в тенге, точные файлы и продолжение после сбоя', async () => {
  const zip = new JSZip();
  const wb = XLSX.utils.book_new();
  const products = [
    [...headings, 'Статус товара', 'Фотографии (пути / ссылки)'],
    ['SKU-1', 'Новый', CATEGORY_NAMES[0], '', 'СКРЫТ', 'media/SKU-1.jpg; media/SKU-1_scheme.png'],
    ['SKU-2', 'Текущий', CATEGORY_NAMES[0], '', 'СКРЫТ', 'media/SKU-2.jpg']
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(products), 'Товары');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ['Артикул Laute', 'РРЦ Казахстан, KZT'], ['SKU-1', 12345]
  ]), 'Цены и поставка');
  zip.file('source/catalog.xlsm', XLSX.write(wb, { type: 'buffer', bookType: 'xlsm' }));
  zip.file('source/images/SKU-1.jpg', Uint8Array.of(255, 216, 255));
  zip.file('source/images/SKU-1_scheme.png', Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10));
  zip.file('source/images/SKU-2.jpg', Uint8Array.of(255, 216, 255));
  const existing = [{ article: 'SKU-2', price: 400, status: 'АКТИВЕН' }];
  const result = await validateCatalogArchive(await zip.generateAsync({ type: 'uint8array' }), existing);
  assert.equal(result.success, true);
  assert.equal(result.archive.mediaCount, 3);
  assert.equal(result.summary.priceFromWorkbookCount, 1);
  assert.equal(result.summary.hidesExistingCount, 0);
  assert.equal(result.validRows[0].price, 12345);
  assert.equal(result.validRows[1].price, 400);

  const uploaded = [];
  const upload = async file => {
    uploaded.push(file.name);
    if (file.name === 'SKU-2.jpg' && uploaded.filter(name => name === file.name).length === 1) throw new Error('Сбой');
    return { url: `https://test.invalid/${file.name}` };
  };
  await assert.rejects(uploadCatalogArchiveMedia(result, upload, () => {}), /SKU-2.jpg: Сбой/);
  const rows = await uploadCatalogArchiveMedia(result, upload, () => {});
  assert.equal(uploaded.length, 4);
  assert.equal(rows[0].drawingUrl, 'https://test.invalid/SKU-1_scheme.png');
  const committed = applyExcelImport([{ ...existing[0], price: 500 }], rows);
  assert.equal(committed.find(p => p.article === 'SKU-2').price, 500);
  assert.ok(committed.every(p => p.status === 'АКТИВЕН'));
});

test('Импорт каталога публикует карточки по умолчанию и сохраняет явное действие «СКРЫТЬ»', async () => {
  const result = await parseAndValidateExcelFile(workbook([
    [...headings, 'Статус товара', 'Статус действия', 'Валюта'],
    ['NEW', 'Новый товар', CATEGORY_NAMES[0], '', 'СКРЫТ', 'ДОБАВИТЬ'],
    ['EXISTING', 'Обновлённый товар', CATEGORY_NAMES[0], 0, 'СКРЫТ', 'ОБНОВИТЬ', '₸'],
    ['HIDE', 'Скрыть товар', CATEGORY_NAMES[0], 100, 'АКТИВЕН', 'СКРЫТЬ'],
    ['BAD', 'Неверная цена', CATEGORY_NAMES[0], -100, 'АКТИВЕН', 'ДОБАВИТЬ']
  ]), [
    { article: 'EXISTING', price: 250, currency: 'RUB', status: 'СКРЫТ' },
    { article: 'HIDE', price: 100, status: 'АКТИВЕН' }
  ], { publishByDefault: true });
  assert.equal(result.summary.missingPriceCount, 1);
  assert.equal(result.summary.hidesExistingCount, 1);
  assert.equal(result.errors.length, 1);
  assert.equal(result.errors[0].article, 'BAD');
  assert.equal(result.validRows[0].status, 'АКТИВЕН');
  assert.equal(result.validRows[0].price, 0);
  assert.equal(result.validRows[1].status, 'АКТИВЕН');
  assert.equal(result.validRows[1].price, 250);
  assert.equal(result.validRows[1].currency, 'RUB');
  assert.equal(result.validRows[2].status, 'СКРЫТ');
});

test('ZIP: неоднозначные или отсутствующие фотографии блокируют весь импорт', async () => {
  const zip = new JSZip();
  zip.file('catalog.xlsx', workbook([
    [...headings, 'Фотографии (пути / ссылки)'],
    ['SKU-1', 'Товар', CATEGORY_NAMES[0], 100, 'media/duplicate.jpg'],
    ['SKU-2', 'Товар', CATEGORY_NAMES[0], 100, 'media/missing.jpg']
  ]));
  zip.file('first/duplicate.jpg', Uint8Array.of(255, 216, 255));
  zip.file('second/duplicate.jpg', Uint8Array.of(255, 216, 255));
  const result = await validateCatalogArchive(await zip.generateAsync({ type: 'uint8array' }), []);
  assert.equal(result.success, false);
  assert.equal(result.errors.length, 2);
  assert.match(result.errors[0].message, /несколько файлов/);
  assert.match(result.errors[1].message, /не найден файл/);
  await assert.rejects(uploadCatalogArchiveMedia(result, () => assert.fail('Загрузка должна быть заблокирована'), () => {}));
});

test('Ручные остатки: матрица, филиал и массовые операции отклоняют дроби и отрицательные числа', async () => {
  const source = fs.readFileSync('src/pages/AdminPage.jsx', 'utf8');
  for (const name of ['handleSaveMatrixCell', 'handleSaveStockRow', 'handleApplyMassStockEdit']) {
    const start = source.indexOf(`const ${name} = async`);
    const end = source.indexOf('\n  };', start);
    for (const value of ['1.5', '-2', '12oops', '']) {
      for (const action of ['set', 'add', 'subtract']) {
        const notices = [];
        const state = { isDemoMode:false, parseStockQuantity, showNotice:(...args)=>notices.push(args), stockLocalEdits:{QA:value}, selectedStockSkus:['QA'], massStockQty:value, massStockAction:action };
        const fn = new Function(...Object.keys(state), `${source.slice(start,end+6)}; return ${name};`)(...Object.values(state));
        await fn(...(name === 'handleSaveMatrixCell' ? ['qa-wh','QA',value] : ['QA']));
        assert.equal(notices.length,1,`${name}: ${value}`);
        assert.equal(notices[0][1],'error');
      }
    }
  }
});

test('Excel: все категории и все поля проходят экспорт → новый импорт → обновление', async () => {
  const products = CATEGORY_NAMES.map((category, index) => ({
    article: `QA-FIELDS-${index}`, name: 'Тестовое изделие', category,
    subcategory: 'Подкатегория', collection: 'Коллекция', brand: 'Aloute',
    description: 'Описание', price: 123.45, currency: '₽', material: 'Латунь',
    color: 'Хром', finish: 'PVD', installType: 'Настенный', purpose: 'Для дома',
    dimensions: '100 мм', weight: '1.5 кг', volume: '0.01 м³', specs: 'Характеристики',
    photo1: 'https://example.com/product.jpg', photo2: 'https://example.com/second.jpg',
    photo3: 'https://example.com/third.jpg', status: index % 2 ? 'СКРЫТ' : 'АКТИВЕН',
    seoTitle: 'SEO заголовок', seoDesc: 'SEO описание', url: `/qa-${index}`,
    extraSpecs: 'Дополнительно', drawingUrl: 'https://example.com/drawing.png',
    boxUrl: 'https://example.com/box.png', cityStock: { Алматы: 7, Москва: 0 }
  }));
  assert.ok(products.length >= 14);
  const buffer = XLSX.write(createCatalogWorkbook(products), { type: 'buffer', bookType: 'xlsx' });
  for (const current of [[], products]) {
    const parsed = await parseAndValidateExcelFile(buffer, current);
    assert.equal(parsed.success, true, JSON.stringify(parsed.errors));
    const imported = applyExcelImport(current, parsed.validRows);
    assert.equal(imported.length, products.length);
    products.forEach((expected, i) => {
      for (const [key, value] of Object.entries(expected)) {
        assert.deepEqual(imported[i][key], value, `${expected.category}: ${key}`);
      }
    });
  }
});

test('Складской Excel: неверное количество отклоняется без округления и удаления символов', async () => {
  const originalReader = globalThis.FileReader;
  globalThis.FileReader = class {
    readAsArrayBuffer(buffer) { this.onload({ target: { result: buffer } }); }
  };
  try {
    const warehouses = [{ id: 'qa-wh', name: 'Тестовый склад' }];
    const products = [{ article: 'QA-1', name: 'Тест', category: 'Аэраторы' }];
    const oldPrice=workbook([['Скидка'],[],['Арт.','НСК','МСК'],['QA-1',5,'51-100 шт.'],['QA-1',5,'51-100 шт.']]);
    const oldWh=[{id:'novosibirsk',name:'Новосибирск'},{id:'moscow',name:'Москва'}];
    const partial=await parseStockExcelClient(oldPrice,'all',products,[],oldWh);
    assert.deepEqual(partial.diffList.map(item=>item.newQuantity),[5]);
    assert.equal(partial.ranges.length,1);
    assert.equal(partial.incompleteMatrix,true);
    const single = workbook([['Артикул','Количество'],['QA-1',4]]);
    await assert.rejects(parseStockExcelClient(single,'all',products,[],warehouses),/Выбери склад/);
    const named = workbook([['Артикул','Количество','Склад'],['QA-1',4,'Тестовый склад']]);
    assert.equal((await parseStockExcelClient(named,'all',products,[],warehouses)).warehouseId,'qa-wh');
    for (const heading of ['Количество', 'Тестовый склад']) {
      for (const qty of [-3, 1.5, '-3', '1.5', '12oops', '1e3', 'Infinity', '2147483648', '9007199254740992']) {
        const result = await parseStockExcelClient(workbook([['Артикул', heading], ['QA-1', qty]]), warehouses[0], products, [], warehouses);
        assert.equal(result.errorCount, 1, `${heading}: ${qty}`);
        assert.equal(result.validCount, 0, `${heading}: ${qty}`);
      }
      for (const qty of [0, 12, '12', '1 234', 2147483647]) {
        const result = await parseStockExcelClient(workbook([['Артикул', heading], ['QA-1', qty]]), warehouses[0], products, [], warehouses);
        assert.equal(result.errorCount, 0, `${heading}: ${qty}`);
        assert.equal(result.diffList[0].newQuantity, Number(String(qty).replace(/\s/g, '')));
      }
      const blank = await parseStockExcelClient(workbook([['Артикул', heading], ['QA-1', '']]), warehouses[0], products, [], warehouses);
      assert.equal(blank.validCount, 0);
    }
    const branches = ['Алматы', 'Новосибирск', 'Москва', 'Китай'].map((name, i) => ({id: `wh-${i}`, name}));
    const existingStock = branches.map(w => ({warehouseId: w.id, sku: 'QA-1', quantity: 3}));
    const matrix = await parseStockExcelClient(workbook([['Артикул', ...branches.map(w => w.name)], ['QA-1', 4, 5, 6, 7]]), branches[0], products, existingStock, branches);
    assert.equal(matrix.warehouseId, 'all');
    assert.deepEqual(matrix.diffList.map(d => [d.warehouseId, d.oldQuantity, d.diff]), branches.map((w, i) => [w.id, 3, i + 1]));
  } finally {
    if (originalReader === undefined) delete globalThis.FileReader;
    else globalThis.FileReader = originalReader;
  }
});

test('Складской Excel: отказ сервера сохраняет предпросмотр и не сообщает об успехе', async () => {
  const source = fs.readFileSync('src/pages/AdminPage.jsx', 'utf8');
  const start = source.indexOf('const handleCommitStockExcel = async () => {');
  assert.ok(start >= 0);
  const end = source.indexOf('\n  };', start);
  const handler = source.slice(start, end + '\n  };'.length);
  for (const fail of [true, false]) {
    const notices = [], modals = [], previews = [], busy = [], loads = [], commits = [];
    const state = {
      isDemoMode: false,
      stockExcelDiff: { warehouseId: 'all', diffList: [{ sku: 'QA', newQuantity: 7 }] },
      stockExcelMode: 'partial', stockExcelReplaceAgreed: false, selectedWarehouseId: 'qa-wh',
      showNotice: (...args) => notices.push(args), setIsStockExcelConfirming: value => busy.push(value),
      setIsStockExcelModalOpen: value => modals.push(value), setStockExcelDiff: value => previews.push(value),
      loadStockData: async id => loads.push(id),
      commitStockExcelImport: async (...args) => { commits.push(args); if (fail) throw new Error('Сессия истекла'); }
    };
    await new Function(...Object.keys(state), `${handler}; return handleCommitStockExcel();`)(...Object.values(state));
    assert.deepEqual(busy, [true, false]);
    assert.equal(commits[0][0], 'all');
    if (fail) {
      assert.deepEqual(notices, [['Сессия истекла', 'error']]);
      assert.deepEqual(modals, []);
      assert.deepEqual(previews, []);
      assert.deepEqual(loads, []);
    } else {
      assert.match(notices[0][0], /успешно/);
      assert.deepEqual(modals, [false]);
      assert.deepEqual(previews, [null]);
      assert.deepEqual(loads, ['qa-wh']);
    }
  }
});

test('CMS: removing the Trump hero preserves saved slide order, visibility, and edits', () => {
  const brand = { id: 'slide-1', title: 'Заголовок сотрудника' };
  const hidden = { id: 'slide-2', isVisible: false };
  const custom = { id: 'editor-slide' };
  const saved = {
    homeBlocks: { heroSlider: [brand, { id: 'slide-trump' }, hidden, custom], materials: { title: 'Материалы' } },
    edits: { 'herocarousel-4:0': { ru: { text: 'Заголовок сотрудника' } } }
  };
  const revised = withoutTrumpHero(saved);
  assert.deepEqual(revised.homeBlocks.heroSlider, [brand, hidden, custom]);
  assert.equal(revised.homeBlocks.materials, saved.homeBlocks.materials);
  assert.equal(revised.edits, saved.edits);
  assert.equal(withoutTrumpHero(revised), revised);
  assert.equal(saved.homeBlocks.heroSlider.length, 4);
});

test('CMS: подписи, видимость, локализация меню и обе схемы SEO', () => {
  const content = {
    navigation: [{ id: 'nav-catalog', route: 'catalog', label: 'Наш каталог', isVisible: false }, { id: 'nav-company', route: 'company', label: 'О нас' }],
    translations: { kz: { nav: { about: 'Біз туралы' } }, kk: { 'nav_nav-catalog': 'Каталог KZ' }, en: { nav: { about: 'About us' } } },
    seo: { pages: { company: { title: 'Прежний SEO', description: 'Описание' } }, about: { title: 'Сохранённый SEO' } }
  };
  assert.equal(getNavigation(content, 'ru', {}).find(p => p.route === 'company').label, 'О нас');
  assert.ok(!getNavigation(content, 'ru', {}).some(p => p.route === 'catalog'));
  assert.equal(getNavigation(content, 'kz', {}).find(p => p.route === 'company').label, 'Біз туралы');
  assert.equal(getNavTranslation(content, 'kz', content.navigation[0]), 'Каталог KZ');
  assert.equal(getPageSeo(content, 'company').title, 'Сохранённый SEO');
  assert.equal(getPageSeo(content, 'about').description, 'Описание');
  assert.equal(getNavigation({}, 'ru', {}).length, 7);
});

test('Категория Excel управляет типом изделия независимо от старого названия', async () => {
  const cases = [
    ['Смесители для ванны', 'Смеситель для ванны'],
    ['Универсальные смесители (ванна/раковина)', 'Универсальный смеситель'],
    ['Кухонные смесители', 'Смеситель для кухни'],
    ['Смесители для раковины', 'Смеситель для раковины'],
    ['Смесители для душа', 'Смеситель для душа'],
    ['Душевые системы и гарнитуры', 'Душевая система'],
    ...['Биде и гигиенический душ', 'Кухонные мойки', 'Картриджи', 'Аэраторы', 'Душевые шланги и лейки', 'Изливы для смесителей', 'Диверторы и эксцентрики', 'Бюджетные душевые кабины', 'Новая категория'].map(c => [c, 'Изделие'])
  ];
  for (const [category, title] of cases) {
    const name = title === 'Изделие' ? 'Изделие' : 'Смеситель для раковины';
    const parsed = await parseAndValidateExcelFile(workbook([headings, ['TEST-1', name, category, 100]]));
    assert.equal(parsed.success, true);
    const [product] = applyExcelImport([], parsed.validRows);
    assert.equal(product.category, category);
    assert.ok(formatProductDisplay(product).title.startsWith(title), category);
  }
});

test('Excel: точные колонки, все дополнительные поля, чертёж и отсутствие сброса остатков', async () => {
  const existing = { article: 'TEST-1', name: 'Изделие', category: 'Картриджи', price: 100, currency: '₽', brand: 'Aloute', url: '/custom-product', status: 'АКТИВЕН', cityStock: { Алматы: 7 }, photo1: 'images/item.jpg', description: 'До', specs: 'До' };
  const rows = [
    ['', 'SEO-описание', ...headings, 'Описание', 'Технические характеристики', 'Подкатегория', 'Статус товара', 'Статус действия', 'Чертёж', 'Упаковка', 'Вес (кг)', 'Дополнительные характеристики'],
    ['', 'SEO', 'TEST-1', 'Изделие', 'Картриджи', 100, 'После', 'Новые характеристики', '35 мм', 'АКТИВЕН', 'ОБНОВИТЬ', 'https://example.com/drawing.png', 'https://example.com/box.png', '1.5', 'Детали']
  ];
  const parsed = await parseAndValidateExcelFile(workbook(rows), [existing]);
  assert.equal(parsed.success, true, JSON.stringify(parsed.errors));
  assert.equal(parsed.summary.toUpdate, 1);
  const [product] = applyExcelImport([existing], parsed.validRows);
  assert.equal(product.description, 'После');
  assert.equal(product.seoDesc, 'SEO');
  assert.equal(product.specs, 'Новые характеристики');
  assert.equal(product.weight, '1.5');
  assert.equal(product.extraSpecs, 'Детали');
  assert.equal(product.drawingUrl, 'https://example.com/drawing.png');
  assert.equal(product.boxUrl, 'https://example.com/box.png');
  assert.deepEqual(product.cityStock, { Алматы: 7 });
  assert.equal(product.photo1, existing.photo1);
  assert.equal(product.brand, existing.brand);
  assert.equal(product.currency, existing.currency);
  assert.equal(product.url, existing.url);
});

test('Excel: ошибочные цены, дубли и явное удаление без потери других товаров', async () => {
  for (const price of ['-10', '12oops', '10.2.3']) {
    const parsed = await parseAndValidateExcelFile(workbook([headings, ['X', 'Изделие', 'Аэраторы', price]]));
    assert.equal(parsed.success, false, price);
  }
  const duplicate = await parseAndValidateExcelFile(workbook([headings, ['X', 'A', 'B', 10], ['x', 'A', 'B', 10]]));
  assert.equal(duplicate.success, false);
  const items = [{ article: 'A' }, { article: 'B' }];
  assert.deepEqual(applyExcelImport(items, [{ article: 'a', actionStatus: 'УДАЛИТЬ' }]).map(p => p.article), ['B']);
});

test('Официальный шаблон читается браузерным импортом', async () => {
  const result = await parseAndValidateExcelFile(fs.readFileSync(new URL('../LAUTE_Catalog.xlsx', import.meta.url)));
  assert.equal(result.success, true);
  assert.equal(result.validRows.length, 12);
});

test('Фото, выбранное сотрудником, имеет приоритет над встроенными картинками SKU', () => {
  for (const article of ['ETH103D', 'ETH163GQ', 'A0163', 'R0101F']) {
    const image = 'https://example.com/new-product.jpg';
    const drawing = 'https://example.com/technical.jpg';
    const classified = classifyProductImages({ article, photo1: image, photo2: drawing, drawingUrl: drawing });
    assert.equal(classified.mainPhoto, image, article);
    assert.deepEqual(classified.drawingPhotos, [drawing]);
    assert.ok(!classified.additionalPhotos.includes(drawing));
  }
});

test('Экспорт → повторный импорт сохраняет все поля и остатки', async () => {
  const product = { article: 'CUSTOM-1', name: 'Аэратор', category: 'Аэраторы', price: 25, status: 'СКРЫТ', drawingUrl: 'https://example.com/drawing.png', boxUrl: 'https://example.com/box.png', cityStock: { Алматы: 7, Москва: 2 } };
  const exported = XLSX.write(createCatalogWorkbook([product]), { type: 'buffer', bookType: 'xlsx' });
  const parsed = await parseAndValidateExcelFile(exported, [product]);
  assert.equal(parsed.success, true);
  const [after] = applyExcelImport([product], parsed.validRows);
  assert.equal(after.status, 'СКРЫТ');
  assert.equal(after.drawingUrl, product.drawingUrl);
  assert.equal(after.boxUrl, product.boxUrl);
  assert.deepEqual(after.cityStock, product.cityStock);
});

test('CMS: серверные отказы, частичное обновление, пустые списки и долговременное чтение', async () => {
  const compiled = await build({ entryPoints: ['src/services/adminApi.js'], bundle: true, packages: 'external', write: false, format: 'cjs', platform: 'node', logLevel: 'silent', define: { 'import.meta.env.BASE_URL': '"/laute/"' } });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', compiled.outputFiles[0].text)(createRequire(import.meta.url), module, module.exports);
  const api = module.exports;
  api.setAuthToken('test-session');
  const cache = new Map([['laute_admin_token', 'test-session']]);
  globalThis.window = {};
  globalThis.localStorage = { getItem: k => cache.get(k) ?? null, setItem: (k, v) => cache.set(k, v), removeItem: k => cache.delete(k) };
  let reject = false;
  let draft = { hero: { title: 'Сохранённый текст' }, order_inquiries: [] };
  let published = { hero: { title: 'Публичный текст' } };
  let products = [{ article: 'X', name: 'Изделие', category: 'Картриджи', price: 100, raw_data: { description: 'Описание', specs: 'Характеристики' } }];
  let stocks = [];
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options = {}) => {
    if (String(url).startsWith('/api/')) return new Response('{}', { status: 404, headers: { 'content-type': 'application/json' } });
    const endpoint = String(url).split('/rest/v1/')[1];
    const args = options.body ? JSON.parse(options.body) : {};
    calls.push({ endpoint, args });
    let data;
    if (endpoint?.startsWith('rpc/')) {
      const fn = endpoint.slice(4);
      if (reject) data = { success: false, error: 'Сессия истекла' };
      else if (fn === 'laute_get_admin_data') data = { draft: structuredClone(draft) };
      else if (fn === 'laute_save_content_draft') { draft = structuredClone(args.p_updates); data = { success: true, draft: structuredClone(draft) }; }
      else if (fn === 'laute_publish_content') { published = structuredClone(draft); data = { success: true, version: '1.0.2' }; }
      else if (fn === 'laute_save_product') { products = [{ ...args.p_product }]; data = { success: true }; }
      else data = { success: true };
    } else if (endpoint?.startsWith('laute_custom_pages?')) data = [{ pages: [] }];
    else if (endpoint?.startsWith('laute_products?')) data = products;
    else if (endpoint?.startsWith('laute_warehouse_stock?')) data = stocks;
    else if (endpoint?.startsWith('laute_site_content?')) data = [{ data: structuredClone(published) }];
    else data = [];
    return new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json' } });
  };
  try {
    assert.deepEqual(await api.fetchWarehouses(), []);
    assert.deepEqual(await api.fetchWarehouseStock(), []);
    assert.equal((await api.fetchSiteContent('published')).hero.title, 'Публичный текст');
    await api.saveSiteContentDraft({ hero: { title: 'Новый текст' } });
    cache.delete('laute_site_content');
    assert.equal((await api.fetchSiteContent('draft')).hero.title, 'Новый текст');
    const publication = await api.publishSiteContent();
    assert.equal(publication.content.hero.title, 'Новый текст');
    assert.equal(publication.content.hasUnpublishedChanges, false);
    assert.equal((await api.fetchSiteContent(false)).hero.title, 'Новый текст');
    await api.updateProduct('X', { price: 150 });
    assert.equal(products[0].name, 'Изделие');
    assert.equal(products[0].specs, 'Характеристики');
    products.push({ article: 'LEGACY-UNTOUCHED', name: 'Старый товар без категории', price: 10 });
    await api.commitExcelImport([{ article: 'X', name: 'Изделие', category: 'Картриджи', price: 150, actionStatus: 'ОБНОВИТЬ' }]);
    const importCall = calls.findLast(c => c.endpoint === 'rpc/laute_import_products');
    assert.deepEqual(importCall.args.p_products.map(p => p.article), ['X']);
    assert.deepEqual(importCall.args.p_deleted_skus, []);
    await api.saveBulkStock([{ warehouseId: 'almaty', sku: 'X', quantity: 7 }]);
    assert.deepEqual(calls.at(-1).args.p_stocks, [{ warehouseId: 'almaty', sku: 'X', quantity: 7 }]);
    await assert.rejects(api.saveStockItem('almaty', 'X', -2), /целым/);
    stocks = [{ warehouse_id: 'almaty', sku: 'X', quantity: 7 }, { warehouse_id: 'moscow', sku: 'Y', quantity: 8 }];
    await api.commitStockExcelImport('all', [{ warehouseId: 'almaty', sku: 'X', newQuantity: 9 }], 'replace');
    assert.deepEqual(calls.at(-1).args.p_stocks, [{ warehouseId: 'almaty', sku: 'X', quantity: 9 }, { warehouseId: 'moscow', sku: 'Y', quantity: 0 }]);
    await api.commitStockExcelImport('almaty', [{ sku: 'X', newQuantity: 9 }], 'replace');
    assert.deepEqual(calls.at(-1).args.p_stocks, [{ warehouseId: 'almaty', sku: 'X', quantity: 9 }]);
    reject = true;
    await assert.rejects(api.createCustomPage({ title: 'Тест', slug: 'test' }), /Сессия истекла/);
    await assert.rejects(api.createWarehouse({ name: 'Склад', city: 'Алматы' }), /Сессия истекла/);
    await assert.rejects(api.saveTerritoryRules([]), /Сессия истекла/);
    await assert.rejects(api.deleteOrderInquiryInAdmin('X'), /Сессия истекла/);
    await assert.rejects(api.fetchSiteContent('draft'), /Сессия истекла/);
    await assert.rejects(api.commitExcelImport([{ article: 'X', actionStatus: 'УДАЛИТЬ' }]), /Сессия истекла/);
  } finally {
    globalThis.fetch = originalFetch;
    delete globalThis.window;
    delete globalThis.localStorage;
  }
});

test('Медиасервис: проверка сессии до Storage и защищённая загрузка', async () => {
  const source = fs.readFileSync(new URL('../supabase/functions/admin-media/index.ts', import.meta.url), 'utf8');
  const compiled = await transform(source, { loader: 'ts', format: 'cjs' });
  let handler;
  let valid = false;
  const calls = [];
  const fakeFetch = async (url, options) => {
    calls.push({ url, options });
    if (url.includes('/rpc/')) return Response.json({ valid });
    return Response.json({ success: true });
  };
  new Function('Deno', 'fetch', compiled.code)({ env: { get: name => ({ SUPABASE_URL: 'https://example.supabase.co', SUPABASE_ANON_KEY: 'public-key', SUPABASE_SERVICE_ROLE_KEY: 'server-secret' }[name]) }, serve: fn => { handler = fn; } }, fakeFetch);
  assert.equal((await handler(new Request('https://example.com/'))).status, 401);
  assert.equal(calls.length, 0);
  assert.equal((await handler(new Request('https://example.com/', { headers: { origin: 'https://untrusted.example', 'x-laute-token': 'test' } }))).status, 403);
  assert.equal((await handler(new Request('https://example.com/', { headers: { 'x-laute-token': 'expired' } }))).status, 401);
  assert.equal(calls.length, 1);
  valid = true;
  const form = new FormData();
  form.append('file', new File(['image'], 'qa.png', { type: 'image/png' }));
  const response = await handler(new Request('https://example.com/', { method: 'POST', headers: { 'x-laute-token': 'valid' }, body: form }));
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.success, true);
  assert.ok(result.url.startsWith('https://example.supabase.co/storage/v1/object/public/laute-media/'));
  assert.equal(calls.at(-1).options.headers.Authorization, 'Bearer server-secret');
  assert.ok(!JSON.stringify(result).includes('server-secret'));
});


test('Явное основное фото CMS сохраняет выбранный слот независимо от имени файла', () => {
  const product = { article: 'ETH103D', imageSlotsExplicit: true, photo1: 'images/new-box-photo.jpg', photo2: 'images/old.jpg', photo3: 'images/third.jpg', drawingUrl: 'images/plan.jpg' };
  const gallery = classifyProductImages(product, '/laute/');
  assert.equal(gallery.mainPhoto, '/laute/images/new-box-photo.jpg');
  assert.deepEqual(gallery.additionalPhotos, ['/laute/images/old.jpg', '/laute/images/third.jpg']);
  assert.deepEqual(gallery.drawingPhotos, ['/laute/images/plan.jpg']);
  assert.equal(classifyProductImages({ ...product, photo1: gallery.mainPhoto }, '/laute/').mainPhoto, gallery.mainPhoto);
});

test('Черновик страницы оставляет прежнюю опубликованную версию доступной', () => {
  const published = { id: 'p', slug: 'before', status: 'ОПУБЛИКОВАН', blocks: [{ title: 'До' }] };
  assert.equal(getPublishedPage({ ...published, slug: 'after', status: 'ЧЕРНОВИК', blocks: [{ title: 'После' }], published }), published);
  assert.equal(getPublishedPage({ status: 'ЧЕРНОВИК' }), null);
  assert.equal(getPublishedPage({ isSystem: true, status: 'ОПУБЛИКОВАН' }), null);
  assert.equal(getPublishedPage({ isSystem: true, useBuilder: true, status: 'ОПУБЛИКОВАН' }).useBuilder, true);
});

test('Категории: связанные товары, повторное чтение и восстановление после отказа', async () => {
  const compiled = await build({ entryPoints: ['src/services/adminApi.js'], bundle: true, packages: 'external', write: false, format: 'cjs', platform: 'node', logLevel: 'silent', define: { 'import.meta.env.BASE_URL': '"/laute/"' } });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', compiled.outputFiles[0].text)(createRequire(import.meta.url), module, module.exports);
  const api = module.exports;
  api.setAuthToken('test-session');
  const originalFetch = globalThis.fetch;
  globalThis.window = {};
  globalThis.localStorage = { getItem: key => key === 'laute_admin_token' ? 'test' : null, setItem() {} };
  let categories = [{ id: 'c', name: 'До' }];
  let products = [{ article: 'X', name: 'Товар', category: 'До', photo1: 'images/first.jpg', photo2: 'images/second.jpg', price: 10 }];
  let failMetadata = false;
  let ignoreWrite = false;
  let pages = [{ id: 'p', title: 'До', slug: 'before', status: 'ОПУБЛИКОВАН', blocks: [] }];
  globalThis.fetch = async (url, options = {}) => {
    const endpoint = String(url).split('/rest/v1/')[1];
    const args = options.body ? JSON.parse(options.body) : {};
    let result = { success: true };
    if (endpoint.startsWith('laute_categories?')) result = [{ categories }];
    if (endpoint.startsWith('laute_products?')) result = products;
    if (endpoint.startsWith('laute_custom_pages?')) result = [{ pages }];
    if (endpoint === 'rpc/laute_import_products') products = args.p_products;
    if (endpoint === 'rpc/laute_save_categories') {
      if (failMetadata) { failMetadata = false; result = { success: false, error: 'Metadata failed' }; }
      else categories = args.p_categories;
    }
    if (endpoint === 'rpc/laute_save_product' && !ignoreWrite) products = [args.p_product];
    if (endpoint === 'rpc/laute_save_custom_pages') pages = args.p_pages;
    return Response.json(structuredClone(result));
  };
  try {
    await api.saveCategories([{ id: 'c', name: 'После' }]);
    assert.equal(products[0].category, 'После');
    assert.equal(categories[0].name, 'После');
    failMetadata = true;
    await assert.rejects(api.saveCategories([{ id: 'c', name: 'Отказ' }]), /Metadata failed/);
    assert.equal(products[0].category, 'После');
    assert.equal(categories[0].name, 'После');
    await assert.rejects(api.saveCategories([]), /перенеси/);
    const photo = await api.updateProduct('X', { photo1: 'images/chosen-box.jpg' });
    assert.equal(photo.photo1, 'images/chosen-box.jpg');
    assert.equal(photo.photo2, 'images/second.jpg');
    assert.equal(classifyProductImages(photo, '/laute/').mainPhoto, '/laute/images/chosen-box.jpg');
    ignoreWrite = true;
    await assert.rejects(api.updateProduct('X', { photo1: 'images/not-saved.jpg' }), /не подтверждено/);
    await api.updateCustomPage('p', { title: 'После', slug: 'after', status: 'ЧЕРНОВИК' });
    assert.equal(getPublishedPage(pages[0]).title, 'До');
    await api.updateCustomPage('p', { status: 'ОПУБЛИКОВАН' });
    assert.equal(getPublishedPage(pages[0]).title, 'После');
    const nativeBlock={id:'native-home-technologies',type:'system_section',route:'home',section:'home-technologies',nativeEdits:{'homepage-24':{ru:{text:'PVD сохранён'}}}};
    await api.updateCustomPage('p',{blocks:[nativeBlock],status:'ЧЕРНОВИК'});
    assert.deepEqual((await api.fetchCustomPages(true))[0].blocks[0].nativeEdits,nativeBlock.nativeEdits);
    assert.ok(!getPublishedPage(pages[0]).blocks[0]?.nativeEdits);
    await api.updateCustomPage('p',{status:'ОПУБЛИКОВАН'});
    assert.deepEqual(getPublishedPage(pages[0]).blocks[0].nativeEdits,nativeBlock.nativeEdits);
    await assert.rejects(api.updateCustomPage('p',{blocks:[{nativeEdits:{x:{ru:{link:'javascript:alert(1)'}}}}]}),/корректную ссылку/);
    await assert.rejects(api.saveSiteContentDraft({ buttons: { x: { action: 'link', link: 'javascript:alert(1)' } } }), /корректную ссылку/);
  } finally {
    globalThis.fetch = originalFetch;
    delete globalThis.window;
    delete globalThis.localStorage;
  }
});


test('Конструктор основных страниц сохраняет рабочие каталог, формы и корзину', () => {
  const page = { isSystem: true, slug: 'catalog', title: 'Каталог', blocks: [{ type: 'hero' }] };
  assert.equal(getEditableBlocks(page)[0].type, 'system_section');
  assert.deepEqual(getEditableBlocks(page).map(b=>b.section), ['catalog-1','catalog-2','catalog-3']);
  assert.equal(getEditableBlocks(page)[0].route, 'catalog');
  assert.equal(getEditableBlocks({ ...page, useBuilder: true }).length, 4);
  assert.equal(getEditableBlocks({ ...page, useBuilder: true, blocks: [{ type: 'system_page', isVisible: false, route: 'wrong' }] })[0].isVisible, true);
  assert.equal(getEditableBlocks({ ...page, useBuilder: true, blocks: [{ type: 'system_page', nativeIntro: { h1: 'Сохранённый заголовок' } }] })[0].nativeIntro.h1, 'Сохранённый заголовок');
});


test('Все секции главной доступны, включая нижние блоки, а контакты сохраняют настоящие карточки', () => {
  const home = getEditableBlocks({ isSystem: true, slug: 'home', blocks: [] });
  assert.deepEqual(home.map(b=>b.section), ['home-hero','home-collections','home-technologies','home-partners','home-service-preview','home-b2b-lead-form']);
  const contacts=[{ id:'contacts-card', type:'contact_cards',items:[{phone:'+123'}] }];
  assert.deepEqual(getEditableBlocks({isSystem:true,slug:'contacts',blocks:contacts}), contacts);
  const edited={...home[2],nativeEdits:{'homepage-24':{ru:{text:'PVD после сохранения'}}}};
  assert.deepEqual(getEditableBlocks({isSystem:true,slug:'home',useBuilder:true,blocks:[edited]}),[edited]);
});

test('Визуальные поля: опубликованные текст, фото и язык отображаются из сохранённых значений', async () => {
  const compiled=await build({entryPoints:['src/components/builder/NativeContent.jsx'],bundle:true,packages:'external',write:false,format:'cjs',platform:'node',logLevel:'silent',define:{'import.meta.env.BASE_URL':'"/laute/"'},plugins:[{name:'mock-context',setup(b){b.onResolve({filter:/context\/AppContext$/},()=>({path:'app-context',namespace:'test'}));b.onLoad({filter:/.*/,namespace:'test'},()=>({contents:"export const useApp = () => ({lang: globalThis.__cmsTestLang || 'ru', siteContent: {}, navigateTo() {}});",loader:'js'}));}}]});
  const module={exports:{}};new Function('require','module','exports',compiled.outputFiles[0].text)(createRequire(import.meta.url),module,module.exports);
  const {EditableNode,NativeContentScope,EditableSection}=module.exports;
  const render=child=>renderToStaticMarkup(React.createElement(NativeContentScope.Provider,{value:{section:'home-technologies',blockId:'native-home-technologies',edits:{title:{ru:{text:'Сохранённый PVD'}},photo:{ru:{src:'images/chosen.jpg',alt:'Новое фото'}}}}},child));
  assert.match(render(React.createElement(EditableNode,{as:'h3',editKey:'title'},'Исходный PVD')),/Сохранённый PVD/);
  assert.match(render(React.createElement(EditableNode,{as:'img',kind:'image',editKey:'photo',src:'images/old.jpg'})),/src="\/laute\/images\/chosen.jpg"/);
  assert.doesNotMatch(render(React.createElement(EditableNode,{as:'h3',editKey:'title'},'Исходный PVD')),/data-native-field/);
  assert.equal(render(React.createElement(EditableSection,{sectionKey:'home-partners'},'Чужая секция')),'');
  globalThis.__cmsTestLang='en';
  try { assert.match(render(React.createElement(EditableNode,{as:'h3',editKey:'title'},'Original PVD')),/Original PVD/); }
  finally {delete globalThis.__cmsTestLang;}
});

test('Page photos: one assignment publishes independently of page and sibling drafts', async () => {
  const { photoSlots, editPhoto, draftKey } = await import('../src/data/pagePhotos.js');
  const published = { slug:'service', isSystem:true, status:'ОПУБЛИКОВАН', blocks:[], title:'Service' };
  const page = { ...published, published, title:'Unpublished', status:'ЧЕРНОВИК' };
  const [cover,mixer,cabin] = photoSlots(page);
  assert.match(cover.src,/hero-six/);
  assert.match(mixer.src,/trump123gq/);
  assert.match(cabin.src,/model-3/);
  const saved = editPhoto(editPhoto(page,cover,'one.jpg'),mixer,'two.jpg');
  assert.equal(photoSlots(saved)[1].src,mixer.src);
  const direct = editPhoto(saved,mixer,'another.jpg',true);
  assert.deepEqual(direct.photoDrafts,saved.photoDrafts);
  assert.deepEqual(direct.published,{...published,photos:{mixer:'another.jpg'}});
  assert.deepEqual(editPhoto(page,cover,'new.jpg',true).published,{...published,photos:{cover:'new.jpg'}});
  assert.throws(()=>editPhoto(saved,mixer,'wrong.jpg'));
  assert.throws(()=>editPhoto(saved,mixer,null,true));
  const result = editPhoto(JSON.parse(JSON.stringify(saved)),mixer,'two.jpg',true);
  assert.equal(result.title,'Unpublished');
  assert.equal(result.status,'ЧЕРНОВИК');
  assert.equal(result.published.title,'Service');
  assert.equal(result.photoDrafts[draftKey(cover)],'one.jpg');
  assert.equal(photoSlots(result)[1].src,'two.jpg');
  assert.deepEqual(photoSlots(result)[2],cabin);
  assert.equal(page.published.photos,undefined);
});

test('Photo placement respects campaign overrides, translations and legacy company blocks',async()=>{
  const { photoSlots, editPhoto } = await import('../src/data/pagePhotos.js');
  const update = (page,slot)=>editPhoto(editPhoto(page,slot,'new.jpg'),slot,'new.jpg',true);
  const content = {homeBlocks:{heroSlider:[{id:'hidden',isVisible:false},{id:'slide-2',image:'images/hero/hero-slide-2.jpg'}]}};
  const page = {slug:'home',status:'ОПУБЛИКОВАН',useBuilder:true,blocks:[{id:'hero',type:'system_section',section:'home-hero',
    nativeEdits:{'herocarousel-1:0':{en:{src:'english.jpg'}}}}]};
  const [first,english] = photoSlots(page,content);
  assert.match(first.src,/shower-scene/);
  assert.deepEqual(first.languages,['ru','kz']);
  assert.deepEqual(photoSlots(update(page,first),content)[1],english);
  const company = {slug:'company',blocks:[{id:'blk-comp-1',type:'hero'}]};
  const original = photoSlots(company);
  for (const [i,slot] of original.entries()) {
    const next = update(company,slot);
    assert.deepEqual(next.blocks,company.blocks);
    const changed = photoSlots(next);
    assert.equal(changed[i].src,'new.jpg');
    assert.equal(changed.filter(item=>item.src==='new.jpg').length,1);
  }
});

test('Interrupted public content and product reads recover in ordered, smaller pieces', async () => {
  const compiled = await build({ entryPoints:['src/services/adminApi.js'], bundle:true, packages:'external',
    write:false, format:'cjs', platform:'node', logLevel:'silent', define:{'import.meta.env.BASE_URL':'"/laute/"'} });
  const module = {exports:{}};
  const products = Array.from({length:53}, (_,i) => ({article:'P'+i}));
  const request = async url => {
    const query = new URL(url).searchParams;
    const select = query.get('select');
    const start = Number(query.get('offset')), size = Number(query.get('limit'));
    if (select === 'data,version' || (start === 10 && size === 10)) throw new DOMException('timeout', 'TimeoutError');
    if (size) return Response.json(products.slice(start, start+size));
    const data = select.includes('messages:') ? {messages:{label:select.slice(-2)}} : {hero:{title:'LAUTE'}};
    return Response.json([{version:'1.0',...data}]);
  };
  new Function('require','module','exports','fetch',compiled.outputFiles[0].text)(
    createRequire(import.meta.url),module,module.exports,request);
  const api = module.exports;
  const content = await api.fetchSiteContent(false);
  assert.equal(content.hero.title,'LAUTE');
  assert.equal(content.translations.kz.label,'kz');
  const actual = await api.fetchProducts(true,true);
  assert.deepEqual(actual.map(p=>p.article),products.map(p=>p.article));
});
