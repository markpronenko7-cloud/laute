import { compactSku, hasFilterConnection, normalizeSearch, parseCatalogQuery, searchCatalog } from './catalogSearch.js';

const comparison = /отлич|сравн|разниц|compare|differ|салыстыр|айырмаш/u;
const small = /небольш|маленьк|компакт|small|compact|шағын|кішкентай/u;
const dimensions = p => [p.dimensions,p.specs,p.extraSpecs].filter(Boolean).join('\n');
function reach(p) {
  const match = dimensions(p).match(/(?:длина излива|вылет(?: излива)?|spout reach)(?: по схеме)?\s*:\s*(\d{2,3})\s*(?:мм|mm)/iu);
  return match ? Number(match[1]) : null;
}

// Prefer different geometries over colour variants of the same model.
function shortlist(matches, compact) {
  const ordered = compact ? [...matches].sort((a,b)=>(reach(a) ?? Infinity) - (reach(b) ?? Infinity)) : matches;
  const seen = new Set();
  const picks = [];
  for (const product of ordered) {
    const key = reach(product) || product.dimensions || product.collection || product.material || product.article;
    if (!seen.has(key)) picks.push(product);
    seen.add(key);
    if (picks.length === 3) break;
  }
  return [...new Set([...picks,...ordered])].slice(0,3);
}

const specFields = [
  [/гарант|warranty|кепілдік/u,/гарант|warranty|кепілдік/iu],
  [/картридж|cartridge/u,/картридж|cartridge/iu],
  [/аэратор|aerator/u,/аэратор|aerator/iu],
  [/высот|height|биікт/u,/высот|height|биікт/iu],
  [/материал|material/u,/материал|material/iu,'material'],
  [/цвет|colou?r|түсі/u,/цвет|colou?r|түсі/iu,'color'],
  [/размер|габарит|излив|spout|dimension|өлшем/u,/излив|spout/iu,'dimensions'],
];

export function catalogAnswer(pool, value, lang, previous = [], lastArticle) {
  const say = (ru,kz,en) => lang === 'en' ? en : lang === 'kz' ? kz : ru;
  const query = normalizeSearch(value);
  const criteria = parseCatalogQuery(query);
  const filter = criteria.features.includes('filter');
  const compact = small.test(query) && criteria.categories.includes('basin');
  const compare = comparison.test(query);
  const bySku = new Map(pool.map(p=>[compactSku(p.article),p]));
  const tokens = query.match(/\b[a-z]+-?\d+[a-z0-9]*(?:-[a-z0-9]+)*\b/gu) || [];
  const explicit = [...new Set(tokens.map(t=>bySku.get(compactSku(t))).filter(Boolean))];
  const prior = previous.map(id=>bySku.get(compactSku(id))).filter(Boolean);
  const field = specFields.find(([pattern])=>pattern.test(query));
  const follow = !tokens.length && (compare || (field && !criteria.categories.length && /у них|перв|втор|трет|these|first|second|third|бірінші|екінші|үшінші/u.test(query)));
  const ordinal = /втор|second|екінші/u.test(query) ? 1 : /трет|third|үшінші/u.test(query) ? 2 : /перв|first|бірінші/u.test(query) ? 0 : -1;
  const matches = !query ? [] : explicit.length ? explicit : follow ? (ordinal < 0 ? prior : [prior[ordinal]].filter(Boolean))
    : searchCatalog(pool,value,'smart',lastArticle);
  const result = (text, products = matches, contextual = follow || !!explicit.length) => ({
    text, products: contextual ? products.slice(0,3) : shortlist(products,compact),
    total: products.length, contextual
  });
  if (compare && (matches.length < 2 || tokens.length > explicit.length)) return result(say(
    'Какие модели сравнить? Введи два артикула из каталога или сначала подбери варианты.',
    'Қай үлгілерді салыстырайық? Екі артикулды енгізіңіз немесе алдымен үлгілерді таңдаңыз.',
    'Which models should I compare? Enter two catalogue SKUs or search for options first.'),[]);
  if (!matches.length) return result(say(
    'В каталоге нет точного совпадения. Уточни артикул или назначение изделия. Для кухни, ванной или раковины?',
    'Дәл сәйкестік табылмады. Артикулды немесе мақсатын нақтылаңыз. Асүйге, ваннаға әлде қолжуғышқа ма?',
    'No exact catalogue match. Check the SKU or tell me where it will go. Kitchen, bath or basin?'));
  if (field && !compare && (explicit.length || follow)) {
    const [,pattern,key] = field;
    return result(matches.slice(0,3).map(p=>{
      const fact = (key && p[key]) || dimensions(p).split(/[\n;]/).find(line=>line.includes(':') && pattern.test(line.split(':')[0]));
      return p.article + ' — ' + (fact || say('в карточке нет этой характеристики','бұл сипаттама көрсетілмеген','not listed on the product card'));
    }).join('\n'));
  }
  const options = compare || explicit.length ? matches.slice(0,3) : shortlist(matches,compact);
  const [a,b] = options;
  const lines = [];
  if (filter) {
    const confirmed = matches.filter(hasFilterConnection);
    if (!confirmed.length) return result(say('Подключение фильтра в карточке не подтверждено. Какая у тебя система очистки?',
      'Сүзгіге қосылу расталмаған. Қандай сүзгі қолданасыз?', 'The card does not confirm filter support. Which filter do you use?'));
    lines.push(say('У этих моделей в каталоге указано подключение к фильтру. Совместимость с конкретной системой нужно сверить по её схеме.',
      'Каталогта сүзгіге қосылу көрсетілген. Нақты жүйемен үйлесімділігін оның сызбасынан тексеріңіз.',
      'The catalogue lists a filter connection. Check the plumbing diagram for compatibility with your specific filter.'));
    if (confirmed.length !== matches.length) return result(lines.join(' '),confirmed,true);
  }
  if (compact) lines.push(say('Для небольшой раковины начни с короткого излива. Сравни вылет с расстоянием от отверстия под смеситель до центра чаши. Какое оно в миллиметрах?',
    'Шағын қолжуғыш үшін қысқа шүмекті қарастырыңыз. Бекіту тесігінен тостаған ортасына дейін қанша миллиметр бар?',
    'Start with a short spout for a small basin. How many millimetres are there from the mounting hole to the centre of the bowl?'));
  if (compare && options.every(reach) && new Set(options.map(reach)).size > 1) {
    const sorted = [...options].sort((a,b)=>reach(a)-reach(b));
    const mm = say('мм','мм','mm');
    lines.push(say('По длине или вылету излива, от меньшего к большему',
      'Шүмек ұзындығы бойынша, қысқадан ұзынға қарай','Spout dimensions, shortest first')+' — '+
      sorted.map(p=>p.article+' · '+reach(p)+' '+mm).join(', ')+'.');
    lines.push(say('Сверь размеры на чертеже с расстоянием до центра чаши.',
      'Сызбадағы өлшемдерді тостаған ортасына дейінгі қашықтықпен салыстырыңыз.',
      'Check the drawing against the distance to the centre of your bowl.'));
  } else if (b && reach(a) && reach(b) && reach(a)!==reach(b)) {
    const [short,long] = reach(a) < reach(b) ? [a,b] : [b,a];
    const delta = reach(long)-reach(short);
    lines.push(say('У '+short.article+' излив на '+delta+' мм короче, чем у '+long.article+'.',
      short.article+' шүмегі '+long.article+' үлгісінен '+delta+' мм қысқа.',
      short.article+' has a '+delta+' mm shorter spout than '+long.article+'.'));
  } else if (b) {
    const difference = ['dimensions','material','color','finish','installType','category'].find(k=>a[k] && b[k] && normalizeSearch(a[k])!==normalizeSearch(b[k]));
    if (difference) lines.push(say('Разница по карточкам','Карточкалардағы айырмашылық','Listed difference')+' — '+a.article+' · '+a[difference]+', '+b.article+' · '+b[difference]+'.');
    else lines.push(say('По заполненным полям различия не подтверждены. Какой параметр важен?',
      'Айырмашылық расталмаған. Қай сипаттама маңызды?', 'No verified difference in the listed fields. Which specification matters?'));
  }
  if (!lines.length) {
    const facts = [a.category,a.color,a.material,a.dimensions].filter(Boolean);
    lines.push(facts.length ? say('В карточке '+a.article+' указано','Карточкадағы деректер','Listed for '+a.article)+' — '+facts.join(' · ')+'.'
      : say('В карточке нет характеристик. Какой параметр тебя интересует?',
        'Сипаттамалар көрсетілмеген. Қандай ақпарат қажет?', 'No specifications listed. What would you like to check?'));
  }
  if (explicit.length && !compare && !filter && !field && query!==normalizeSearch(a.article)) lines.unshift(say(
    'Прямого ответа в характеристиках нет. Уточни, какой параметр проверить.',
    'Нақты жауап жоқ. Қай сипаттаманы тексеру керек?', 'The specifications do not confirm this. Which detail should I check?'));
  return result(lines.join(' '));
}
