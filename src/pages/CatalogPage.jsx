import { usePhotoSwipe } from '../components/usePhotoSwipe';
import ProductBrand from '../components/ProductBrand';
import { usePagePhoto } from '../components/usePagePhoto';
import { EditableNode, EditableSection, NativeSectionGate } from '../components/builder/NativeContent';
import { PageText } from '../components/PageText';
import { SiteAction } from '../components/SiteAction';
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { fetchCategories } from '../services/adminApi';
import { useApp } from '../context/AppContext';
import { 
  ArrowRight, 
  PackageCheck, 
  Info, 
  ArrowUpRight,
  Columns2,
  MapPin, 
  Sparkles, 
  Layers,
  CheckCircle2,
  Warehouse,
  ShoppingBag,
  Plus,
  Minus,
  Check
} from 'lucide-react';
import { classifyProductImages, formatProductDisplay } from '../utils/imageHelper';
import { formatCatalogPrice } from '../utils/catalogPrice';
import { getInteriorProductPhoto, getStudioProductPhoto } from '../data/studioProductPhotos';
import { catalogRoute, collectionKey, collectionName, productBrand, searchCatalog } from '../utils/catalogSearch';
import { CatalogSearchBar } from '../components/CatalogSearchBar';

import { categoryPhotos, normalizeCategory } from '../utils/categoryPhotos';

function ProductMedia({ children, preview, interior }) {
  const [alternate, setAlternate] = useState(false);
  const [ready, setReady] = useState(false);
  const swipe = usePhotoSwipe(() => setAlternate(value => !value));
  return (
    <div className="sku-card-media" data-alternate={alternate && ready} {...(preview ? swipe : {})}>
      {children}
      {preview && <img className="sku-preview" data-interior={interior} data-ready={ready}
        src={preview} alt="" loading="lazy" onLoad={() => setReady(true)} onError={() => setReady(false)} />}
      {ready && <span className="sku-frames" aria-hidden="true" />}
    </div>
  );
}

// Keep category cards usable when the external photo host is unavailable.
const categoryCovers = {
  'basin-mixers': 'leo101q',
  'bath-mixers': 'leo123q',
  'universal-mixers': 'eth103d',
  'kitchen-mixers': 'btc103sgq',
  'shower-systems': 'leo194h',
  'shower-cabins': 'model-1'
};

const catalogShowcase = [
  { id: 'kitchen-mixers', labels: { ru: 'Смесители для кухни', kz: 'Асүй араластырғыштары', en: 'Kitchen mixers' } },
  { id: 'basin-mixers', labels: { ru: 'Смесители для раковины', kz: 'Қолжуғыш араластырғыштары', en: 'Basin mixers' } },
  { id: 'bath-mixers', labels: { ru: 'Смесители для ванны', kz: 'Ванна араластырғыштары', en: 'Bath mixers' } },
  { id: 'shower-systems', labels: { ru: 'Душевые системы', kz: 'Душ жүйелері', en: 'Shower systems' } },
  { id: 'shower-cabins', labels: { ru: 'Душевые кабины', kz: 'Душ кабиналары', en: 'Shower cabins' } },
  { id: 'bidet-hygiene', labels: { ru: 'Гигиена', kz: 'Гигиена', en: 'Hygiene' } },
  { id: 'sinks', labels: { ru: 'Кухонные мойки', kz: 'Асүй жуғыштары', en: 'Kitchen sinks' } }
];
const defaultCatalogTitles = new Set([
  'Каталог продукции LAUTE', 'Каталог продукции', 'Номенклатура продукции LAUTE',
  'LAUTE өнім номенклатурасы', 'LAUTE Product Catalog', 'LAUTE Product Nomenclature'
]);

export const CatalogPage = () => {
  const pagePhoto = usePagePhoto('catalog');
  const { 
    lang, 
    t, 
    routeSearch,
    navigateTo,
    openPartnerModal, 
    openAuthModal, 
    products, region, setRegion, country, setCountry, geography,
    getProductPrice,
    getProductCurrency,
    partnerAccount,
    lastArticle, openProductModal,
    startComparison,
    addToCart,
    updateCartQuantity,
    getCartItemQuantity,
    openCartModal,
    cartDistinctCount,
    cartTotalUnits,
    cartCurrencyTotals,
    adminSession,
    isB2BAuthorized,
    warehousesList,
    activeWarehouseId,
    activeWarehouse,
    setClientSelectedWarehouse,
    getStockForSku
  } = useApp();

  const [filtersOpen, setFiltersOpen] = useState(false);
  const [stockOpen, setStockOpen] = useState(false);
  const [catalogView, setCatalogView] = useState('categories');
  const [selectedCategory, setCategory] = useState('all');
  const [selectedSubcategory, setSelectedSubcategory] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [requestedBrand, setBrand] = useState('');
  const [page, setPage] = useState(0);
  const previousRegion = useRef(region);
  const grid = useRef(null);
  const [selectedCollection, setSelectedCollection] = useState('');
  const [selectedMounting, setSelectedMounting] = useState('all');
  const catalogToolbar = useRef(null);
  const focusResults = () => {
    catalogToolbar.current?.focus({ preventScroll: true });
    catalogToolbar.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
  };
  const updateSearchQuery = query => {
    setSearchQuery(query);
    if (query.trim()) setCatalogView('products');
  };
  const setSelectedCategory = (category, subcategory = '') => {
    setCategory(category);
    setSelectedSubcategory(subcategory);
  };
  const openCategory = (category, subcategory) => {
    setCatalogView('products');
    setSelectedCategory(category, subcategory);
    setSearchQuery('');
    setSelectedCollection('');
    navigateTo(catalogRoute({ brand, category, subcategory, mode: 'smart' }));
    focusResults();
  };

  const [categorySettings, setCategorySettings] = useState([]);
  useEffect(() => { let active = true; fetchCategories().then(data => { if (active) setCategorySettings(data); }); return () => { active = false; }; }, []);

  const baseUrl = import.meta.env.BASE_URL;
  const cat = t.catalogPage || {};
  const shortTitle = lang === 'en' ? 'Product catalog' : lang === 'kz' ? 'Өнім каталогы' : 'Каталог продукции';
  const catalogTitle = title => defaultCatalogTitles.has(title.trim()) ? shortTitle : title;

  const getImgUrl = (path) => {
    if (!path) return `${baseUrl}laute-logo.png`;
    if (path.startsWith('http://') || path.startsWith('https://')) return path;
    const clean = path.replace(/^\//, '');
    return `${baseUrl}${clean}`;
  };

  const categoryTranslations = {
    'kitchen-mixers': {
      name: { ru: 'Кухонные смесители', kz: 'Асүй араластырғыштары', en: 'Kitchen Mixers' },
      badge: { ru: 'Высокий спрос', kz: 'Жоғары сұраныс', en: 'High Demand' },
      desc: {
        ru: 'Смесители с высоким изливом, подключением питьевого фильтра, гибким изливом и выдвижной лейкой. Керамический картридж.',
        kz: 'Биік шүмегі бар, ауыз су сүзгісі қосылатын, икемді шүмегі және тартылатын сусепкіші бар араластырғыштар. Керамикалық картридж.',
        en: 'Mixers with high spout, filtered drinking water connection, flexible spout and pull-out spray. Ceramic cartridge.'
      },
      filters: {
        ru: 'Под фильтр • Гибкий излив • Выдвижная лейка • Однорычажные',
        kz: 'Сүзгіге арналған • Икемді шүмек • Тартылатын сусепкіш • Біртұтқалы',
        en: 'Filter connection • Flexible spout • Pull-out spray • Single lever'
      },
      specs: {
        ru: ['Высота излива: 180–320 мм', 'Подключение фильтра: опционально', 'Управление: однорычажное', 'Материал: сантехническая латунь'],
        kz: ['Шүмек биіктігі: 180–320 мм', 'Сүзгіні қосу: таңдау бойынша', 'Басқару: біртұтқалы', 'Материал: сантехникалық жез'],
        en: ['Spout height: 180–320 mm', 'Filter connection: optional', 'Control: single lever', 'Material: plumbing brass']
      }
    },
    'basin-mixers': {
      name: { ru: 'Смесители для раковины', kz: 'Қолжуғыш араластырғыштары', en: 'Basin Mixers' },
      badge: { ru: 'Базовая программа', kz: 'Негізгі бағдарлама', en: 'Core Line' },
      desc: {
        ru: 'Низкие и высокие модели для накладных чаш, настенные варианты со стабильным картриджем и экономичным аэратором.',
        kz: 'Үстеме тостағандарға арналған аласа және биік модельдер, тұрақты картриджі және үнемді аэраторы бар қабырғалық нұсқалар.',
        en: 'Low and high models for countertop bowls, wall-mounted options with durable cartridge and eco aerator.'
      },
      filters: {
        ru: 'Низкие • Высокие для чаш • Настенные • С донным клапаном',
        kz: 'Аласа • Тостағандарға арналған биік • Қабырғалық • Түптік клапанмен',
        en: 'Low • High for vessel sinks • Wall-mounted • With click-clack'
      },
      specs: {
        ru: ['Высота: 140–280 мм', 'Для накладных чаш', 'Мягкий аэратор', 'Керамический узел'],
        kz: ['Биіктігі: 140–280 мм', 'Үстеме тостағандар үшін', 'Жұмсақ аэратор', 'Керамикалық торап'],
        en: ['Height: 140–280 mm', 'For vessel bowls', 'Soft aerator', 'Ceramic cartridge']
      }
    },
    'bath-mixers': {
      name: { ru: 'Смесители для ванны', kz: 'Ванна араластырғыштары', en: 'Bath Mixers' },
      badge: { ru: 'Надёжность', kz: 'Сенімділік', en: 'Durability' },
      desc: {
        ru: 'Модели с коротким монолитным или длинным поворотным изливом, настенного монтажа и врезные на борт ванны.',
        kz: 'Қысқа тұтас немесе ұзын бұрылмалы шүмегі бар, қабырғаға орнатылатын және ванна бортына кіріктірілетін модельдер.',
        en: 'Models with short fixed or long swivel spout, wall-mounted and bathtub rim deck-mounted.'
      },
      filters: {
        ru: 'Короткий излив • Длинный поворотный • Настенный • На борт',
        kz: 'Қысқа шүмек • Ұзын бұрылмалы • Қабырғалық • Бортқа орнатылатын',
        en: 'Short spout • Long swivel • Wall mount • Deck mount'
      },
      specs: {
        ru: ['Длина излива: 100–350 мм', 'Межосевое: 150 мм', 'Дивертор: флажковый/кнопочный', 'Душевой выход: G 1/2"'],
        kz: ['Шүмек ұзындығы: 100–350 мм', 'Ось аралығы: 150 мм', 'Дивертор: жалаушалы/түймелі', 'Душ шығысы: G 1/2"'],
        en: ['Spout length: 100–350 mm', 'Center distance: 150 mm', 'Diverter: lever/pull', 'Shower outlet: G 1/2"']
      }
    },
    'universal-mixers': {
      name: { ru: 'Универсальные смесители (ванна/раковина)', kz: 'Әмбебап араластырғыштар (ванна/қолжуғыш)', en: 'Universal Mixers (Bath/Basin)' },
      badge: { ru: 'Популярная серия', kz: 'Танымал топтама', en: 'Popular Series' },
      desc: {
        ru: 'Классические решения с длинным поворотным изливом 300–400 мм для совмещённого обслуживания ванны и умывальника.',
        kz: 'Ванна мен жуғышқа бірлескен қызмет көрсетуге арналған ұзын 300–400 мм бұрылмалы шүмегі бар классикалық шешімдер.',
        en: 'Classic solutions with long swivel spout 300–400 mm for combined bath and basin use.'
      },
      filters: {
        ru: 'Поворотный излив 300–400 мм • Настенный монтаж • С душевым набором',
        kz: 'Бұрылмалы шүмек 300–400 мм • Қабырғалық орнату • Душ жиынтығымен',
        en: 'Swivel spout 300–400 mm • Wall mounted • With shower set'
      },
      specs: {
        ru: ['Вылет излива: 300–400 мм', 'Угол поворота: 360°', 'Стандартная посадка 150 мм', 'Надёжный переключатель'],
        kz: ['Шүмек шығуы: 300–400 мм', 'Бұрылу бұрышы: 360°', 'Стандартты бекіту 150 мм', 'Сенімді ауыстырғыш'],
        en: ['Spout projection: 300–400 mm', 'Swivel angle: 360°', 'Standard 150 mm fitting', 'Durable diverter']
      }
    },
    'shower-mixers': {
      name: { ru: 'Смесители для душа', kz: 'Душ араластырғыштары', en: 'Shower Mixers' },
      badge: { ru: 'Компактные', kz: 'Ықшам', en: 'Compact' },
      desc: {
        ru: 'Компактные смесители без излива наружного и скрытого монтажа, обеспечивающие эргономичное управление душевой зоной.',
        kz: 'Душ аймағын эргономикалық басқаруды қамтамасыз ететін, шүмексіз, сыртқы және жасырын орнатылатын ықшам араластырғыштар.',
        en: 'Compact spoutless mixers for exposed and concealed installation, providing ergonomic shower control.'
      },
      filters: {
        ru: 'Без излива • Наружный монтаж • Встраиваемый блок',
        kz: 'Шүмексіз • Сыртқы монтаж • Кіріктірілетін блок',
        en: 'Spoutless • Exposed mount • Concealed body'
      },
      specs: {
        ru: ['Монтаж: настенный / скрытый', 'Подключение: 1/2"', 'Плавная регулировка', 'Шумопоглощение'],
        kz: ['Орнату: қабырғалық / жасырын', 'Қосылу: 1/2"', 'Бірқалыпты реттеу', 'Шу басу'],
        en: ['Mount: wall / concealed', 'Inlet: 1/2"', 'Smooth regulation', 'Noise reduction']
      }
    },
    'bidet-hygiene': {
      name: { ru: 'Биде и гигиенический душ', kz: 'Биде және гигиеналық душ', en: 'Bidet & Hygienic Shower' },
      badge: { ru: 'Комфорт', kz: 'Жайлылық', en: 'Comfort' },
      desc: {
        ru: 'Смесители на биде с поворотным аэратором, а также встраиваемые и настенные комплекты гигиенического душа со шлангом и лейкой.',
        kz: 'Бұрылмалы аэраторы бар бидеге арналған араластырғыштар, сондай-ақ түтігі мен сусепкіші бар гигиеналық душтың кіріктірілетін және қабырғалық жиынтықтары.',
        en: 'Bidet mixers with swivel aerator, as well as concealed and wall-mounted hygienic shower sets with hose and handset.'
      },
      filters: {
        ru: 'Для биде • Комплект гигиенического душа • Встраиваемые',
        kz: 'Биде үшін • Гигиеналық душ жиынтығы • Кіріктірілетін',
        en: 'For bidet • Hygienic shower set • Concealed'
      },
      specs: {
        ru: ['Шланг с защитой от перекручивания', 'Лейка с клапаном Stop', 'Компактный настенный держатель'],
        kz: ['Бұралудан қорғалған түтік', 'Stop клапаны бар сусепкіш', 'Ықшам қабырға ұстағышы'],
        en: ['Anti-twist hose', 'Handset with Stop valve', 'Compact wall bracket']
      }
    },
    'sinks': {
      name: { ru: 'Кухонные мойки', kz: 'Асүй жуғыштары', en: 'Kitchen Sinks' },
      badge: { ru: 'Многофункциональные', kz: 'Көпфункционалды', en: 'Multifunctional' },
      desc: {
        ru: 'Нержавеющие кухонные мойки различной толщины стали и конфигураций: с крылом, интегрированным водопадом, коландером и шумоизоляцией.',
        kz: 'Тот баспайтын болаттан жасалған әртүрлі қалыңдықтағы және конфигурациядағы асүй жуғыштары: қанаты бар, кіріктірілген сарқырамасы бар, коландері және дыбыс оқшаулағышы бар.',
        en: 'Stainless steel kitchen sinks of various thicknesses and configurations: with drainboard, waterfall, colander, and noise insulation.'
      },
      filters: {
        ru: 'Врезные • Подстольные • С крылом • Интегрированные системы',
        kz: 'Ойып орнатылатын • Үстеласты • Қанаты бар • Кіріктірілген жүйелер',
        en: 'Inset • Undermount • With drainboard • Integrated systems'
      },
      specs: {
        ru: ['Шумоизоляционное покрытие', 'Глубина чаши: 180–220 мм', 'Комплект сливной арматуры', 'Отверстия под смеситель/дозатор'],
        kz: ['Шу оқшаулайтын жабын', 'Тостаған тереңдігі: 180–220 мм', 'Ағызу арматурасының жиынтығы', 'Араластырғыш/мөлшерлегіш ойықтары'],
        en: ['Sound-deadening pads', 'Bowl depth: 180–220 mm', 'Waste kit included', 'Pre-punched tap holes']
      }
    },
    'shower-systems': {
      name: { ru: 'Душевые системы и гарнитуры', kz: 'Душ жүйелері мен гарнитурлары', en: 'Shower Systems & Sets' },
      badge: { ru: 'Премиум дизайн', kz: 'Премиум дизайн', en: 'Premium Design' },
      desc: {
        ru: 'Душевые стойки с регулировкой высоты, широкими верхними тропическими душами, ручными лейками с несколькими режимами струи.',
        kz: 'Биіктігі реттелетін душ бағандары, кең үстіңгі тропикалық душтары, бірнеше ағын режимі бар қол сусепкіштері.',
        en: 'Shower columns with adjustable height, broad overhead rain showers, and multi-mode hand sprays.'
      },
      filters: {
        ru: 'С изливом • Без излива • С термостатом • С регулировкой стойки',
        kz: 'Шүмегі бар • Шүмексіз • Термостатпен • Бағанды реттеумен',
        en: 'With spout • Without spout • Thermostatic • Telescopic rail'
      },
      specs: {
        ru: ['Регулировка стойки: 850–1250 мм', 'Диаметр верхнего душа: 200–300 мм', 'Шланг 1.5 м', 'Защита от известкового налёта'],
        kz: ['Бағанды реттеу: 850–1250 мм', 'Үстіңгі душ диаметрі: 200–300 мм', 'Түтік 1.5 м', 'Әк қағынан қорғау'],
        en: ['Rail height: 850–1250 mm', 'Head diameter: 200–300 mm', '1.5 m hose', 'Anti-calc silicone nozzles']
      }
    },
    'cartridges': {
      name: { ru: 'Картриджи', kz: 'Картридждер', en: 'Cartridges' },
      badge: { ru: 'Комплектующие', kz: 'Бөлшектер', en: 'Components' },
      desc: {
        ru: 'Оригинальные керамические картриджи различных диаметров (25, 35, 40 мм) с увеличенным ресурсом циклов открывания-закрывания.',
        kz: 'Ашу-жабу циклдерінің ресурсы ұлғайтылған әртүрлі диаметрлі (25, 35, 40 мм) түпнұсқа керамикалық картридждер.',
        en: 'Genuine ceramic cartridges of various diameters (25, 35, 40 mm) with extended open-close cycle endurance.'
      },
      filters: {
        ru: '25 мм • 35 мм • 40 мм • С ножками / без ножек',
        kz: '25 мм • 35 мм • 40 мм • Аяқтары бар / аяқтары жоқ',
        en: '25 mm • 35 mm • 40 mm • With/without legs'
      },
      specs: {
        ru: ['Ресурс: до 500 000 циклов', 'Керамические пластины высокой плотности', 'Стабильная работа при скачках давления'],
        kz: ['Ресурс: 500 000 циклге дейін', 'Жоғары тығыздықтағы керамикалық тақталар', 'Қысым өзгергенде тұрақты жұмыс'],
        en: ['Cycle life: up to 500,000', 'High density ceramic discs', 'Stable under pressure spikes']
      }
    },
    'aerators': {
      name: { ru: 'Аэраторы', kz: 'Аэраторлар', en: 'Aerators' },
      badge: { ru: 'Экономия воды', kz: 'Суды үнемдеу', en: 'Water Saving' },
      desc: {
        ru: 'Водосберегающие аэраторы с защитой от известковых отложений, поворотные шарнирные насадки с мягким насыщением струи воздухом.',
        kz: 'Әк шөгінділерінен қорғалған су үнемдейтін аэраторлар, су ағынын ауамен жұмсақ қанықтыратын бұрылмалы шарнирлі саптамалар.',
        en: 'Water-saving anti-calc aerators, swivel nozzles with soft air-enriched flow.'
      },
      filters: {
        ru: 'Внутренняя резьба • Наружная резьба • Поворотные • Эко-режим',
        kz: 'Ішкі бұранда • Сыртқы бұранда • Бұрылмалы • Эко-режим',
        en: 'Female thread • Male thread • Swivel • Eco flow'
      },
      specs: {
        ru: ['Экономия расхода воды до 30%', 'Силиконовая сетка легкой очистки', 'Стандартные резьбы M24 / M22'],
        kz: ['Су шығынын 30%-ға дейін үнемдеу', 'Оңай тазаланатын силикон тор', 'M24 / M22 стандартты бұрандалары'],
        en: ['Water saving up to 30%', 'Easy clean silicone mesh', 'Standard M24 / M22 threads']
      }
    },
    'hoses-showers': {
      name: { ru: 'Душевые шланги и лейки', kz: 'Душ түтіктері мен сусепкіштері', en: 'Shower Hoses & Handsets' },
      badge: { ru: 'Расходные узлы', kz: 'Шығын тораптары', en: 'Consumables' },
      desc: {
        ru: 'Усиленные шланги двойного плетения с защитой от перекручивания (anti-twist) и эргономичные лейки с самоочищающимися форсунками.',
        kz: 'Бұралудан қорғалған қос өрілген күшейтілген түтіктер (anti-twist) және өздігінен тазаланатын форсункалары бар эргономикалық сусепкіштер.',
        en: 'Reinforced anti-twist double-lock hoses and ergonomic shower handsets with self-cleaning nozzles.'
      },
      filters: {
        ru: 'Шланги 1.5–2.0 м • Лейки 1–5 режимов • Anti-twist защита',
        kz: 'Түтіктер 1.5–2.0 м • 1–5 режимі бар сусепкіштер • Anti-twist қорғанысы',
        en: 'Hoses 1.5–2.0 m • Handsets 1–5 modes • Anti-twist system'
      },
      specs: {
        ru: ['Латунные конусы подключения G 1/2"', 'Устойчивость на разрыв до 50 кг', 'Хромированный ударопрочный ABS'],
        kz: ['G 1/2" жез қосылу конустары', '50 кг дейін үзілуге төзімділік', 'Хромдалған соққыға төзімді ABS'],
        en: ['Brass G 1/2" nuts', 'Tensile resistance up to 50 kg', 'Chrome-plated durable ABS']
      }
    },
    'spouts': {
      name: { ru: 'Изливы для смесителей', kz: 'Араластырғыш шүмектері', en: 'Mixer Spouts' },
      badge: { ru: 'Запасные части', kz: 'Қосалқы бөлшектер', en: 'Spare Parts' },
      desc: {
        ru: 'Поворотные изливы различной длины (S-образные, плоские, круглые) из утолщённой латуни со стандартной гайкой крепления 3/4".',
        kz: 'Стандартты 3/4" бекіту гайкасы бар қалыңдатылған латуньнен жасалған әртүрлі ұзындықтағы (S-тәрізді, жалпақ, дөңгелек) бұрылмалы шүмектер.',
        en: 'Swivel spouts of various lengths (S-shaped, flat, tubular) made of heavy brass with standard 3/4" union nut.'
      },
      filters: {
        ru: 'Длина 200–400 мм • Плоские • Круглые трубчатые • S-образные',
        kz: 'Ұзындығы 200–400 мм • Жалпақ • Дөңгелек құбырлы • S-тәрізді',
        en: 'Length 200–400 mm • Flat • Tubular • S-curve'
      },
      specs: {
        ru: ['Толщина стенки 1.0–1.2 мм', 'Двойные кольцевые уплотнители', 'Предустановленный аэратор'],
        kz: ['Қабырға қалыңдығы 1.0–1.2 мм', 'Қос сақиналы тығыздағыштар', 'Алдын ала орнатылған аэратор'],
        en: ['Wall thickness 1.0–1.2 mm', 'Double O-ring seal', 'Pre-installed aerator']
      }
    },
    'diverters-fittings': {
      name: { ru: 'Диверторы и эксцентрики', kz: 'Диверторлар мен эксцентриктер', en: 'Diverters & Eccentrics' },
      badge: { ru: 'Инженерные узлы', kz: 'Инженерлік тораптар', en: 'Fittings' },
      desc: {
        ru: 'Переключатели потока (диверторы) флажкового и штокового типа, усиленные латунные эксцентрики и декоративные отражатели.',
        kz: 'Жалауша және өзекше түріндегі ағынды ауыстырып-қосқыштар (диверторлар), күшейтілген жез эксцентриктер және сәндік шағылыстырғыштар.',
        en: 'Lever and pull-up diverters, reinforced brass eccentric adapters, and decorative flanges.'
      },
      filters: {
        ru: 'Кнопочные диверторы • Флажковые • Эксцентрики 3/4" на 1/2"',
        kz: 'Түймелі диверторлар • Жалаушалы • 3/4"-тен 1/2"-ке дейінгі эксцентриктер',
        en: 'Pull diverters • Lever diverters • 3/4" to 1/2" eccentrics'
      },
      specs: {
        ru: ['Усиленный металл', 'Точная геометрия резьбы', 'Комплектация с уплотнителями'],
        kz: ['Күшейтілген металл', 'Бұранданың дәл геометриясы', 'Тығыздағыштармен жабдықталуы'],
        en: ['Heavy-duty brass', 'Precision threading', 'Washers included']
      }
    },
    'shower-cabins': {
      name: { ru: 'Бюджетные душевые кабины', kz: 'Үнемді душ кабиналары', en: 'Economy Shower Cabins' },
      badge: { ru: 'Специальная линия', kz: 'Арнайы желі', en: 'Special Line' },
      desc: {
        ru: 'Практичные душевые кабины с закалённым безопасным стеклом, надёжными поддонами, раздвижными дверями и продуманной сборкой.',
        kz: 'Шыңдалған қауіпсіз әйнегі, сенімді табандары, сырғымалы есіктері және ойластырылған құрастырылуы бар практикалық душ кабиналары.',
        en: 'Practical shower cabins with tempered safety glass, durable trays, sliding doors, and modular assembly.'
      },
      filters: {
        ru: '80х80 • 90х90 • Низкий поддон • Высокий поддон • Без крыши / с крышей',
        kz: '80х80 • 90х90 • Аласа табан • Биік табан • Шатырсыз / шатырмен',
        en: '80x80 • 90x90 • Low tray • High tray • Open top / roofed'
      },
      specs: {
        ru: ['Закалённое стекло: 4–5 мм', 'Профиль: анодированный алюминий', 'Акриловый поддон с металлическим каркасом', 'Роликовая система плавного хода'],
        kz: ['Шыңдалған әйнек: 4–5 мм', 'Профиль: анодталған алюминий', 'Металл қаңқасы бар акрил табан', 'Бірқалыпты жүрісті роликті жүйе'],
        en: ['Tempered glass: 4–5 mm', 'Anodized aluminum frame', 'Acrylic tray with metal subframe', 'Smooth-gliding roller system']
      }
    }
  };

  const regionalProducts = useMemo(() => products.filter(p => p.status !== 'СКРЫТ' &&
    !categorySettings.some(c => c.name === p.category && c.isVisible === false)), [products, categorySettings]);
  const brands = useMemo(() => [...new Set(regionalProducts.map(productBrand))]
    .sort((a,b) => a === 'LAUTE' ? -1 : b === 'LAUTE' ? 1 : a.localeCompare(b)), [regionalProducts]);
  const brand = brands.includes(requestedBrand) ? requestedBrand : '';
  const activeProducts = useMemo(() => brand
    ? regionalProducts.filter(p => productBrand(p) === brand) : regionalProducts, [regionalProducts, brand]);
  const resetFilters = () => {
    setBrand('');
    setSelectedCategory('all');
    setSelectedCollection('');
    setSelectedMounting('all');
    setSearchQuery('');
    navigateTo(catalogRoute({view: catalogView === 'products' ? 'products' : ''}));
  };
  useEffect(() => {
    if (previousRegion.current !== region) {
      previousRegion.current = region;
      resetFilters();
    }
  }, [region]);
  const photos = useMemo(() => categoryPhotos(activeProducts, categorySettings, pagePhoto), [activeProducts, categorySettings, pagePhoto]);
  const productCategories = photos.map(entry=>entry.name);

  // Show only categories that actually contain products in the current catalog.
  const categoryDefinitions = [
    { id: 'kitchen-mixers', mounting: 'deck' },
    { id: 'basin-mixers', mounting: 'deck' },
    { id: 'bath-mixers', mounting: 'wall' },
    { id: 'universal-mixers', mounting: 'wall' },
    { id: 'shower-mixers', mounting: 'wall' },
    { id: 'bidet-hygiene', mounting: 'wall' },
    { id: 'sinks', mounting: 'deck' },
    { id: 'shower-systems', mounting: 'wall' },
    { id: 'cartridges', mounting: 'internal' },
    { id: 'aerators', mounting: 'internal' },
    { id: 'hoses-showers', mounting: 'internal' },
    { id: 'spouts', mounting: 'internal' },
    { id: 'diverters-fittings', mounting: 'internal' },
    { id: 'shower-cabins', mounting: 'cabin' }
  ];
  const categories = photos.map(({name:sourceCategory,items:categoryProducts,src:image}) => {
    const item = categoryDefinitions.find((candidate) => categoryTranslations[candidate.id]?.name?.ru === sourceCategory);

    const subcategories = [...new Set(categoryProducts.map(p => normalizeCategory(p.subcategory)).filter(Boolean))];
    if (!item) {
      return {
        id: sourceCategory,
        sourceCategory,
        name: sourceCategory,
        image,
        mounting: 'other',
        count: categoryProducts.length,
        subcategories
      };
    }
    const tr = categoryTranslations[item.id] || {};
    return {
      ...item,
      sourceCategory,
      image,
      count: categoryProducts.length,
      subcategories,
      name: tr.name?.[lang] || tr.name?.ru || item.id,
      badge: tr.badge?.[lang] || tr.badge?.ru || '',
      desc: tr.desc?.[lang] || tr.desc?.ru || '',
      filters: tr.filters?.[lang] || tr.filters?.ru || '',
      specs: tr.specs?.[lang] || tr.specs?.ru || []
    };
  });

  const orderedCategories = categories.map(c => {
    const saved = categorySettings.find(item => item.name === c.sourceCategory);
    return saved ? { ...c, name: saved.name, desc: saved.description || c.desc, order: saved.order ?? 999 } : { ...c, order: 999 };
  }).sort((a,b) => a.order - b.order);
  const subcategoryOptions = orderedCategories.find(c => c.sourceCategory === selectedCategory)?.subcategories || [];
  const collectionOptions = useMemo(() => [...new Map(activeProducts.filter(p => collectionKey(p.collection))
    .map(p => [collectionKey(p.collection), collectionName(p.collection)])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [activeProducts]);
  const categoriesInCollection = selectedCollection
    ? new Set(activeProducts.filter(p => collectionKey(p.collection) === selectedCollection).map(p => normalizeCategory(p.category)))
    : null;
  const availableProductCategories = categoriesInCollection
    ? productCategories.filter(name => name === selectedCategory || categoriesInCollection.has(name))
    : productCategories;
  const collectionLabel = lang === 'en' ? 'Collection' : lang === 'kz' ? 'Топтама' : 'Коллекция';
  const queryCategory = new URLSearchParams(routeSearch).get('category');
  const linkedCategory = queryCategory ? categoryTranslations[queryCategory]?.name?.ru || queryCategory : 'all';
  useEffect(() => {
    const params = new URLSearchParams(routeSearch);
    const collection = collectionKey(params.get('collection'));
    setBrand(params.get('brand') || '');
    const query = params.get('q') || '';
    const hasFilter = collection || query || linkedCategory !== 'all' || params.get('view') === 'products';
    setCatalogView(hasFilter ? 'products' : 'categories');
    setCategory(linkedCategory);
    setSelectedSubcategory(params.get('subcategory') || '');
    setSelectedCollection(collection);
    setSearchQuery(query);
    if (hasFilter) {
      const frame = requestAnimationFrame(() => catalogToolbar.current?.scrollIntoView({ block: 'start', behavior: 'instant' }));
      return () => cancelAnimationFrame(frame);
    }
  }, [routeSearch, linkedCategory]);

  // Filter Categories
  const filteredCategories = orderedCategories.filter(c => {
    const matchesCat = selectedCategory === 'all' || c.sourceCategory === selectedCategory;
    const matchesMount = selectedMounting === 'all' || c.mounting === selectedMounting;
    const matchesSearch = searchQuery === '' || 
      c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (c.desc || '').toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCat && matchesMount && matchesSearch;
  });

  // Filter Live Products
  const candidates = useMemo(() => activeProducts.filter(p => {
    const matchesCat = selectedCategory === 'all' || normalizeCategory(p.category) === selectedCategory;
    const matchesSubcategory = !selectedSubcategory || normalizeCategory(p.subcategory) === selectedSubcategory;
    const matchesCollection = !selectedCollection || collectionKey(p.collection) === selectedCollection;
    return matchesCat && matchesSubcategory && matchesCollection;
  }), [activeProducts, selectedCategory, selectedSubcategory, selectedCollection]);
  const filteredProducts = useMemo(() => searchCatalog(candidates, searchQuery, 'smart', lastArticle),
    [candidates, searchQuery, lastArticle]);
  const pageSize = 24;
  const pages = Math.ceil(filteredProducts.length / pageSize);
  useEffect(() => setPage(0), [candidates, searchQuery]);
  const changePage = index => {
    setPage(index);
    grid.current?.focus({preventScroll:true});
    grid.current?.scrollIntoView({block:'start', behavior:'instant'});
  };
  const openCard = (event, action) => {
    if (!event.target.closest('button,a,input,select,textarea,[contenteditable=true]')) action();
  };

  return (
    <div className="page-wrapper catalog-page" data-view={catalogView}>
      {/* Page Header */}
      <EditableSection sectionKey="catalog-1" className="page-header catalog-hero-header">
        <div className="container">
          <div className="catalog-masthead">
            <EditableNode as="h1" editKey={"catalogpage-2"} kind="text" introRoute="catalog" introField="h1" formatText={catalogTitle} className="page-title">{cat.title || shortTitle}</EditableNode>
            <div className="catalog-header-actions">
              <EditableNode as={SiteAction} editKey={"catalogpage-4"} kind="button" controlId="catalog-1"
                type="button"
                className="btn btn-primary catalog-cart-trigger-btn"
                onClick={openCartModal}
              >
                <ShoppingBag size={17} />
                <span>{cat.openCartBtn || 'Корзина заявки'}</span>
                {cartTotalUnits > 0 && (
                  <span className="catalog-cart-count-pill">
                    {cartTotalUnits} шт.
                    {Object.entries(cartCurrencyTotals).map(([currency, amount]) => ` · ${formatCatalogPrice(amount, currency)}`).join('')}
                  </span>
                )}
              </EditableNode>

              {isB2BAuthorized || adminSession ? (
                <EditableNode as={SiteAction} editKey={"catalogpage-5"} kind="button" controlId="catalog-2" type="button" className="btn btn-outline catalog-b2b-btn" onClick={openAuthModal}>
                  <CheckCircle2 size={15} color="#10B981" />
                  <span>Склад: {activeWarehouse?.name || 'Не выбран'}</span>
                </EditableNode>
              ) : (
                <EditableNode as={SiteAction} editKey={"catalogpage-6"} kind="button" controlId="catalog-3" type="button" className="btn btn-outline catalog-b2b-btn" onClick={openAuthModal}>
                  <PackageCheck size={16} />
                  <span>{cat.authBtn || 'Авторизоваться для просмотра остатков'}</span>
                </EditableNode>
              )}
            </div>
          </div>
          <div className="catalog-tools" ref={catalogToolbar} tabIndex={-1}>
            <label><span>{{ru:'Страна',kz:'Ел',en:'Country'}[lang]}</span>
              <select value={country} onChange={e=>setCountry(e.target.value)}>
                {geography.filter(c=>c.kind === 'country').map(c=><option key={c.id} value={c.id}>{c.names?.[lang] || c.names?.ru || c.id}</option>)}
              </select>
            </label>
            {country === 'RU' && <label><span>{{ru:'Регион',kz:'Аймақ',en:'Region'}[lang]}</span>
              <select value={region} onChange={e=>setRegion(e.target.value)}>
                <option value="siberia">{{ru:'Сибирь',kz:'Сібір',en:'Siberia'}[lang]}</option>
                <option value="moscow">{{ru:'Москва',kz:'Мәскеу',en:'Moscow'}[lang]}</option>
              </select>
            </label>}
            <CatalogSearchBar candidates={candidates} query={searchQuery} onQuery={updateSearchQuery}
              onSearch={() => {
                setCatalogView('products');
                navigateTo(catalogRoute({
                  brand, q: searchQuery.trim(),
                  mode: 'smart',
                  collection: selectedCollection,
                  category: selectedCategory === 'all' ? '' : selectedCategory,
                  subcategory: selectedSubcategory,
                  view: 'products',
                }));
                focusResults();
              }} />
          </div>
          <div className="catalog-entry">
            <figure className="catalog-feature">
              <a className="catalog-feature-banner" href={baseUrl + catalogRoute({ collection: 'sky' })} onClick={event => {
                if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                event.preventDefault();
                navigateTo(catalogRoute({ collection: 'sky' }));
                focusResults();
              }}>
                <img src={pagePhoto('sky')} alt="" width="1536" height="1024" fetchPriority="high" />
                <span className="catalog-feature-link"><span>SKY <small>{collectionLabel}</small></span><ArrowRight size={18} aria-hidden="true" /></span>
              </a>
            </figure>
            <nav className="catalog-showcase" aria-label={cat.allCategories || shortTitle}>
              {catalogShowcase.map(({ id, labels }) => {
                const category = categories.find(item => item.id === id);
                if (!category) return null;
                return (
                  <button type="button" className="catalog-showcase-link" key={id} onClick={() => openCategory(category.sourceCategory)}>
                    <span>{labels[lang] || labels.ru}</span>
                    <small>{category.count}</small>
                    <ArrowRight size={19} aria-hidden="true" />
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      </EditableSection>

      {/* Stock Notice & Rules */}
      <EditableSection sectionKey="catalog-2" className="stock-notice-bar">
        <div className="container">
          <button type="button" className="catalog-fold" aria-expanded={stockOpen} onClick={() => setStockOpen(!stockOpen)}>
            {{ ru:'Условия и остатки', kz:'Шарттар мен қалдықтар', en:'Terms and stock' }[lang]} <span aria-hidden="true">{stockOpen ? '−' : '+'}</span>
          </button>
          <div className="notice-inner">
            <div className="notice-lead">
              {isB2BAuthorized || adminSession ? (
                <Warehouse size={18} color="#0D9488" />
              ) : (
                <Info size={18} className="notice-icon" />
              )}
              <div className="notice-text">
                {isB2BAuthorized || adminSession ? (
                  <>
                    <strong>Служебные остатки филиала LAUTE:</strong>{' '}
                    {activeWarehouse
                      ? `Показываются фактические остатки склада «${activeWarehouse.name}» (${activeWarehouse.city || activeWarehouse.country}).`
                      : 'Склад по умолчанию для выбранного региона не назначен.'}
                  </>
                ) : (
                  <>
                    <strong>{cat.stockTitle || 'Статус складов'}:</strong>{' '}
                    {cat.stockDesc ||
                      'Остатки по складам доступны авторизованным дилерам. В публичном каталоге указаны розничные цены для формирования первичной заявки менеджеру без регистрации.'}
                  </>
                )}
              </div>
            </div>

            {(isB2BAuthorized || adminSession) && (
              <div className="notice-warehouse-switcher">
                <EditableNode as="span" editKey={"catalogpage-7"} kind="text">Сменить склад:</EditableNode>
                <select
                  value={activeWarehouseId || ''}
                  onChange={(e) => setClientSelectedWarehouse(e.target.value || null)}
                  className="notice-warehouse-select"
                >
                  <option value="">(По умолчанию для региона)</option>
                  {warehousesList.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({w.city || w.country})
                    </option>
                  ))}
                </select>
              </div>
            )}

          </div>
        </div>
      </EditableSection>

      {/* Main Catalog Workspace */}
      <EditableSection sectionKey="catalog-3" className="catalog-main-section">
        <div className="container">
          {/* View switcher + Cart summary bar */}
          <div className="catalog-view-switcher-bar" tabIndex={-1}>
            <div className="view-toggle-group">
              <EditableNode as="button" editKey={"catalogpage-9"} kind="button"
                type="button"
                aria-pressed={catalogView === 'categories'}
                className={`view-toggle-btn ${catalogView === 'categories' ? 'active' : ''}`}
                onClick={() => {
                  setCatalogView('categories');
                  setSelectedCategory('all');
                  setSelectedMounting('all');
                  setSearchQuery('');
                  setSelectedCollection('');
                  setBrand('');
                  navigateTo('catalog');
                }}
              >
                <Layers size={15} />
                <span className="catalog-short">{{ru:'Категории',kz:'Санаттар',en:'Categories'}[lang]}</span>
                <span className="catalog-long">{(cat.allCategories || 'Все категории').replace(/\s*\(\d+\)\s*$/, '')} ({categories.length})</span>
              </EditableNode>
              <EditableNode as="button" editKey={"catalogpage-8"} kind="button"
                type="button"
                aria-pressed={catalogView === 'products'}
                className={`view-toggle-btn ${catalogView === 'products' ? 'active' : ''}`}
                onClick={() => {
                  setCatalogView('products');
                  setSelectedCategory('all');
                  setSearchQuery('');
                  setSelectedCollection('');
                  navigateTo(catalogRoute({ brand, view: 'products' }));
                }}
              >
                <Sparkles size={15} />
                <span className="catalog-short">{{ru:'Товары',kz:'Тауарлар',en:'Products'}[lang]} · {activeProducts.length}</span>
                <span className="catalog-long">
                  {cat.allProductsTab || 'Вся номенклатура'} ({activeProducts.length})
                </span>
              </EditableNode>
            </div>

            <div className="catalog-toolbar-right">
              {catalogView === 'products' && (
                <span className="catalog-found-counter">
                  {filteredProducts.length} {cat.foundModels || 'позиций в номенклатуре'}
                </span>
              )}

              <EditableNode as="button" editKey={"catalogpage-10"} kind="button"
                type="button"
                className={`catalog-inline-cart-btn ${cartDistinctCount > 0 ? 'has-items' : ''}`}
                onClick={openCartModal}
              >
                <ShoppingBag size={16} />
                <span>{cat.openCartBtn || 'Корзина заявки'}</span>
                <span className="catalog-inline-cart-badge">{cartTotalUnits}</span>
              </EditableNode>
            </div>
          </div>

          <div className="catalog-tools catalog-refine">
            <label className="brand-picker"><span>{{ru:'Бренд',kz:'Бренд',en:'Brand'}[lang]}</span>
              {brand && <ProductBrand name={brand} />}
              <select value={brand} onChange={e=>{
                const nextBrand = e.target.value;
                setBrand(nextBrand);
                const collection = regionalProducts.some(p => (!nextBrand || productBrand(p) === nextBrand)
                  && collectionKey(p.collection) === selectedCollection) ? selectedCollection : '';
                setSelectedCollection(collection);
                navigateTo(catalogRoute({
                  brand: nextBrand, view: 'products', q: searchQuery.trim(),
                  collection, category: selectedCategory === 'all' ? '' : selectedCategory,
                  subcategory: selectedSubcategory
                }));
                setCatalogView('products');
              }}>
                <option value="">{{ru:'Все бренды',kz:'Барлық брендтер',en:'All brands'}[lang]}</option>
                {brands.map(name=><option key={name}>{name}</option>)}
              </select>
            </label>
            {collectionOptions.length > 0 && (
              <label className="catalog-collection-select">
                <span>{collectionLabel}</span>
                <select value={selectedCollection} onChange={event => {
                  const collection = event.target.value;
                  setSelectedCollection(collection);
                  setCatalogView('products');
                  navigateTo(catalogRoute({ brand, collection, category: selectedCategory !== 'all' ? selectedCategory : '', subcategory: selectedSubcategory, q: searchQuery.trim(), mode: 'smart', view: 'products' }));
                  focusResults();
                }}>
                  <option value="">{lang === 'en' ? 'All collections' : lang === 'kz' ? 'Барлық топтама' : 'Все коллекции'}</option>
                  {collectionOptions.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
                </select>
              </label>
            )}
          </div>
          <button type="button" className="catalog-fold" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(!filtersOpen)}>
            {{ru:'Фильтры', kz:'Сүзгілер', en:'Filters'}[lang]}
            {selectedCategory !== 'all' && catalogView === 'products' && <span>{selectedCategory}</span>}
            {selectedCollection && <span>{collectionOptions.find(([key]) => key === selectedCollection)?.[1] || selectedCollection}</span>}
            <span aria-hidden="true">{filtersOpen ? '−' : '+'}</span>
          </button>
          <div className="catalog-controls-bar">
            {catalogView === 'products' && availableProductCategories.length > 0 && (
              <div className="mounting-filter-group">
                <EditableNode as="span" editKey={"catalogpage-11"} kind="text" className="filter-label">
                  {lang === 'kz' ? 'Санат:' : lang === 'en' ? 'Category:' : 'Категория:'}
                </EditableNode>
                <div className="filter-chips">
                  <EditableNode as="button" editKey={"catalogpage-12"} kind="button"
                    type="button"
                    className={`chip-btn ${selectedCategory === 'all' ? 'active' : ''}`}
                    onClick={() => setSelectedCategory('all')}
                  >
                    {lang === 'kz' ? 'Барлығы' : lang === 'en' ? 'All' : 'Все'}
                  </EditableNode>
                  {availableProductCategories.map((cName) => (
                    <button
                      key={cName}
                      type="button"
                      className={`chip-btn ${selectedCategory === cName ? 'active' : ''}`}
                      onClick={() => setSelectedCategory(cName)}
                    >
                      {cName}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {catalogView === 'products' && subcategoryOptions.length > 0 && (
              <div className="mounting-filter-group catalog-subcategory-filter">
                <span className="filter-label">{lang === 'kz' ? 'Ішкі санат' : lang === 'en' ? 'Subcategory' : 'Подкатегория'}</span>
                <div className="filter-chips">
                  <button type="button" className={`chip-btn ${!selectedSubcategory ? 'active' : ''}`} aria-pressed={!selectedSubcategory} onClick={() => setSelectedSubcategory('')}>
                    {lang === 'kz' ? 'Барлығы' : lang === 'en' ? 'All' : 'Все'}
                  </button>
                  {subcategoryOptions.map(name => (
                    <button key={name} type="button" className={`chip-btn ${selectedSubcategory === name ? 'active' : ''}`} aria-pressed={selectedSubcategory === name} onClick={() => setSelectedSubcategory(name)}>{name}</button>
                  ))}
                </div>
              </div>
            )}

            {catalogView === 'categories' && (
              <div className="mounting-filter-group">
                <EditableNode as="span" editKey={"catalogpage-13"} kind="text" className="filter-label">
                  {lang === 'kz' ? 'Орнату түрі:' : lang === 'en' ? 'Mounting type:' : 'Тип монтажа:'}
                </EditableNode>
                <div className="filter-chips">
                  <EditableNode as="button" editKey={"catalogpage-14"} kind="button"
                    type="button"
                    className={`chip-btn ${selectedMounting === 'all' ? 'active' : ''}`}
                    onClick={() => setSelectedMounting('all')}
                  >
                    {cat.allMountings || 'Все типы монтажа'}
                  </EditableNode>
                  <EditableNode as="button" editKey={"catalogpage-15"} kind="button"
                    type="button"
                    className={`chip-btn ${selectedMounting === 'deck' ? 'active' : ''}`}
                    onClick={() => setSelectedMounting('deck')}
                  >
                    {cat.deckMounting || 'На борт (раковина / мойка)'}
                  </EditableNode>
                  <EditableNode as="button" editKey={"catalogpage-16"} kind="button"
                    type="button"
                    className={`chip-btn ${selectedMounting === 'wall' ? 'active' : ''}`}
                    onClick={() => setSelectedMounting('wall')}
                  >
                    {cat.wallMounting || 'Настенный монтаж'}
                  </EditableNode>
                  <EditableNode as="button" editKey={"catalogpage-17"} kind="button"
                    type="button"
                    className={`chip-btn ${selectedMounting === 'internal' ? 'active' : ''}`}
                    onClick={() => setSelectedMounting('internal')}
                  >
                    {lang === 'kz' ? 'Бөлшектер' : lang === 'en' ? 'Components' : 'Комплектующие'}
                  </EditableNode>
                </div>
              </div>
            )}
          </div>

          {/* VIEW 1: LIVE PRODUCTS GRID */}
          {catalogView === 'products' && (
            <div className="live-products-grid" ref={grid} tabIndex={-1}>
              {filteredProducts.slice(page * pageSize, (page + 1) * pageSize).map((p) => {
                const displayInfo = formatProductDisplay(p);
                const imgInfo = classifyProductImages(p, baseUrl);
                // Главной фотографией всегда должен быть сам смеситель (imgInfo.mainPhoto отфильтровывает чертежи и коробки)
                const studioPhoto = getStudioProductPhoto(p, baseUrl);
                const mainPhotoSrc = studioPhoto || imgInfo.mainPhoto || getImgUrl(p.photo1);
                const interior = getInteriorProductPhoto(p, baseUrl);
                const preview = interior || imgInfo.additionalPhotos.find(url =>
                  url !== mainPhotoSrc && !imgInfo.boxPhotos.includes(url)) || imgInfo.drawingPhotos[0];
                const qtyInCart = getCartItemQuantity(p.article);
                const rawPrice = Number(getProductPrice(p));
                const hasKnownPrice = Number.isFinite(rawPrice) && rawPrice > 0;

                return (
                  <article key={p.article} className="product-sku-card" onClick={e => openCard(e, () => openProductModal(p))}>
                    <ProductMedia key={preview} preview={preview} interior={!!interior}>
                      <img
                        src={mainPhotoSrc}
                        alt={displayInfo.title}
                        className={`sku-product-img${studioPhoto ? ' studio-product-img' : ''}`}
                        loading="lazy"
                        onError={(e) => {
                          if (!e.currentTarget.src.endsWith('/laute-logo.png')) e.currentTarget.src = `${baseUrl}laute-logo.png`;
                        }}
                      />
                      {p.isPopular && <span className="sku-pop-badge">{lang === 'en' ? 'Bestseller' : lang === 'kz' ? 'Хит өнім' : 'Лидер продаж'}</span>}
                    </ProductMedia>

                    <div className="sku-card-content">
                      <ProductBrand name={productBrand(p)} />
                      <div className="sku-meta-line">
                        <span className="sku-category-tag">{p.category}</span>
                        <span className="sku-art-badge">{cat.skuLabel || 'АРТ.'} {p.article}</span>
                      </div>

                      <h3 className="sku-card-title" title={displayInfo.title}>
                        <button type="button" onClick={() => openProductModal(p)} aria-label={`${displayInfo.title}, ${p.article}`}>{displayInfo.title}</button>
                      </h3>

                      {displayInfo.subtitle && (
                        <div className="sku-card-subtitle">
                          <span className="sku-subtitle-badge">{displayInfo.subtitle}</span>
                        </div>
                      )}

                      <div className="sku-card-bottom-area">
                        <div className="sku-price-row">
                          <div className="sku-price-block">
                            <span className="sku-price-label">
                              {partnerAccount?.role === 'partner' ? 'Твоя цена' : cat.retailPriceLabel || 'Публичная розничная цена'}
                            </span>
                            <div className={`sku-price ${!hasKnownPrice ? 'is-on-request' : ''}`}>
                              {hasKnownPrice
                                ? formatCatalogPrice(rawPrice, getProductCurrency(p))
                                : cat.priceOnRequest || 'Цена по запросу'}
                            </div>
                          </div>
                        </div>

                        <div className="sku-stock-summary">
                          {isB2BAuthorized || adminSession ? (() => {
                            const stock = getStockForSku(p.article);
                            if (stock.status === 'in_stock') {
                              return (
                                <>
                                  <MapPin size={13} color="#0D9488" />
                                  <span style={{ color: '#0D9488', fontWeight: 600 }}>
                                    {stock.warehouseName}: {stock.label}
                                  </span>
                                </>
                              );
                            } else if (stock.status === 'out_of_stock') {
                              return (
                                <>
                                  <MapPin size={13} color="#D97706" />
                                  <span style={{ color: '#D97706', fontWeight: 600 }}>
                                    {stock.warehouseName}: 0 шт. (под заказ)
                                  </span>
                                </>
                              );
                            } else if (stock.status === 'no_warehouse') {
                              return (
                                <>
                                  <MapPin size={13} color="#64748B" />
                                  <span>Склад не выбран</span>
                                </>
                              );
                            } else {
                              return (
                                <>
                                  <MapPin size={13} color="#64748B" />
                                  <span>{stock.warehouseName}: Нет данных</span>
                                </>
                              );
                            }
                          })() : (
                            <>
                              <MapPin size={13} color="#64748B" />
                              <span>{{ru:'Складские остатки: в B2B кабинете',kz:'Қоймадағы қалдықтар B2B кабинетінде',en:'Stock levels in your B2B account'}[lang]}</span>
                            </>
                          )}
                        </div>

                        {/* КНОПКИ КАРТОЧКИ: Подробнее + Сравнить (верхний ряд), Добавить в корзину (полноширинная кнопка снизу без обрезания) */}
                        <div className="sku-card-actions">
                          <div className="sku-card-secondary-actions">
                            <SiteAction controlId="catalog-details"
                              type="button"
                              className="sku-btn-secondary sku-action-detail"
                              onClick={() => openProductModal(p)}
                            >
                              <ArrowUpRight size={18} />
                              <span>{cat.detailsBtn || 'Подробнее'}</span>
                            </SiteAction>

                            <SiteAction controlId="catalog-compare"
                              type="button"
                              className="sku-btn-secondary sku-action-compare"
                              onClick={() => startComparison(p)}
                            >
                              <Columns2 size={18} />
                              <span>{cat.compareBtn || 'Сравнить'}</span>
                            </SiteAction>
                          </div>

                          {qtyInCart > 0 ? (
                            <div className="sku-cart-active-row">
                              <div className="sku-cart-stepper">
                                <button
                                  type="button"
                                  className="sku-stepper-btn"
                                  onClick={() => updateCartQuantity(p.article, qtyInCart - 1)}
                                  aria-label="Уменьшить количество"
                                >
                                  <Minus size={14} />
                                </button>
                                <span key={qtyInCart} className="sku-stepper-value cart-item-confirmation" role="status">
                                  <Check size={13} aria-hidden="true" />
                                  <span>{cat.inCartLabel || 'В корзине'}: {qtyInCart}</span>
                                </span>
                                <button
                                  type="button"
                                  className="sku-stepper-btn"
                                  onClick={() => addToCart(p, 1)}
                                  aria-label="Увеличить количество"
                                >
                                  <Plus size={14} />
                                </button>
                              </div>
                              <button
                                type="button"
                                className="sku-open-cart-mini"
                                onClick={openCartModal}
                                title={cat.openCartBtn || 'Открыть корзину'}
                              >
                                <ShoppingBag size={15} />
                              </button>
                            </div>
                          ) : (
                            <SiteAction controlId="catalog-add"
                              type="button"
                              className="sku-btn-add-cart"
                              onClick={() => addToCart(p, 1)}
                            >
                              <ShoppingBag size={15} />
                              <span>{cat.addToCartBtn || 'Добавить в корзину'}</span>
                            </SiteAction>
                          )}
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}

              {pages > 1 && <div className="catalog-pager">
                <button className="btn btn-outline" disabled={!page} onClick={()=>changePage(page-1)}>{{ru:'Назад',kz:'Артқа',en:'Previous'}[lang]}</button>
                <span aria-live="polite">{page+1} / {pages}</span>
                <button className="btn btn-primary" disabled={page+1 >= pages} onClick={()=>changePage(page+1)}>{{ru:'Далее',kz:'Келесі',en:'Next'}[lang]} <ArrowRight size={16}/></button>
              </div>}
              {filteredProducts.length === 0 && (
                <div className="empty-catalog-state" style={{ gridColumn: '1 / -1' }}>
                  <EditableNode as="p" editKey={"catalogpage-18"} kind="text">{lang === 'en' ? 'No products match your search.' : lang === 'kz' ? 'Сұраныс бойынша өнім табылмады.' : 'По вашему поисковому запросу товаров не найдено.'}</EditableNode>
                  <EditableNode as="button" editKey={"catalogpage-19"} kind="button"
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={resetFilters}
                  >
                    {cat.resetFilters || 'Сбросить фильтры'}
                  </EditableNode>
                </div>
              )}
            </div>
          )}

          {/* VIEW 2: CATEGORIES WITH CURRENT PRODUCTS */}
          {catalogView === 'categories' && (
            <div className="catalog-grid">
              {filteredCategories.map(cItem => (
                <article key={cItem.id} className="catalog-card" onClick={e => openCard(e, () => openCategory(cItem.sourceCategory))}>
                  <div className={`card-media ${cItem.image ? '' : 'card-media-empty'}`}>
                    {cItem.image && <img data-photo={'category:' + cItem.sourceCategory} src={cItem.image} alt="" className="card-product-img" loading="lazy"
                      onError={({ currentTarget }) => {
                        const cover = categoryCovers[cItem.id];
                        const fallback = cover ? `${baseUrl}images/products/interiors/${cover}.webp` : `${baseUrl}laute-logo.png`;
                        if (currentTarget.getAttribute('src') !== fallback) currentTarget.src = fallback;
                      }} />}
                    <span className="card-badge">
                      {cItem.count} {lang === 'en' ? 'models' : lang === 'kz' ? 'модель' : 'мод.'}
                    </span>
                  </div>

                  <div className="card-content">
                    <h3 className="card-title">{cItem.name}</h3>
                    {cItem.desc && <p className="card-desc">{cItem.desc}</p>}
                    {cItem.subcategories.length > 0 && (
                      <ul className="catalog-subcategory-links">
                        {cItem.subcategories.map(name => (
                          <li key={name}><button type="button" onClick={() => openCategory(cItem.sourceCategory, name)}>{name}</button></li>
                        ))}
                      </ul>
                    )}

                    <div className="card-footer">
                      <SiteAction controlId="catalog-4"
                        type="button"
                        className="btn btn-primary btn-sm category-open"
                        aria-label={lang === 'en' ? `Browse ${cItem.name}` : lang === 'kz' ? `${cItem.name} модельдерін көру` : `Смотреть модели: ${cItem.name}`}
                        onClick={() => openCategory(cItem.sourceCategory)}
                      >
                        <span>
                          {lang === 'kz'
                            ? 'Модельдерді көру'
                            : lang === 'en'
                            ? 'Browse Models'
                            : 'Смотреть модели'}
                        </span>
                        <ArrowRight size={14} />
                      </SiteAction>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}

          {/* Empty state for categories */}
          {catalogView === 'categories' && filteredCategories.length === 0 && (
            <div className="empty-catalog-state">
              <EditableNode as="p" editKey={"catalogpage-20"} kind="text">
                {lang === 'kz'
                  ? 'Сұранысыңыз бойынша санаттар табылмады. Сүзгілерді тазартып көріңіз.'
                  : lang === 'en'
                  ? 'No categories found matching your criteria. Try resetting filters.'
                  : 'По вашему запросу категорий не найдено. Попробуйте сбросить фильтры.'}
              </EditableNode>
              <EditableNode as="button" editKey={"catalogpage-21"} kind="button"
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => {
                  setSelectedCategory('all');
                  setSelectedMounting('all');
                  setSearchQuery('');
                }}
              >
                {cat.resetFilters || 'Сбросить фильтры'}
              </EditableNode>
            </div>
          )}

          {/* Нижний информационный блок каталога */}
          <div className="catalog-bottom-banner">
            <div className="banner-text">
              <EditableNode as="span" editKey={"catalogpage-22"} kind="text" className="catalog-banner-overline">
                {lang === 'en' ? 'Direct cooperation with the LAUTE factory' : lang === 'kz' ? 'LAUTE зауытымен тікелей серіктестік' : 'Прямое сотрудничество с заводом LAUTE'}
              </EditableNode>
              <EditableNode as="h3" editKey={"catalogpage-23"} kind="text">{cat.notFoundTitle || 'Не нашли нужную позицию?'}</EditableNode>
              <EditableNode as="p" editKey={"catalogpage-24"} kind="text">
                {cat.notFoundDesc ||
                  'Завод LAUTE производит индивидуальные партии под проектные спецификации застройщиков и оптовых клиентов.'}
              </EditableNode>
            </div>
            <div className="catalog-banner-actions">
              {cartDistinctCount > 0 && (
                <EditableNode as={SiteAction} editKey={"catalogpage-25"} kind="button" controlId="catalog-5" type="button" className="btn btn-outline catalog-banner-cart-btn" onClick={openCartModal}>
                  <ShoppingBag size={16} />
                  <span>
                    {cat.openCartBtn || 'Корзина заявки'} ({cartTotalUnits})
                  </span>
                </EditableNode>
              )}
              <EditableNode as={SiteAction} editKey={"catalogpage-26"} kind="button" controlId="catalog-6" type="button" className="btn btn-primary" onClick={openPartnerModal}>
                <span>{cat.requestObjectBtn || 'Запросить подбор под объект'}</span>
                <ArrowRight size={16} />
              </EditableNode>
            </div>
          </div>
        </div>
      </EditableSection>
    </div>
  );
};
export default CatalogPage;
