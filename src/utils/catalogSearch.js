const collections = { arb: 'Arbitrum', arbitrum: 'Arbitrum', leo: 'Leo', link: 'Link', trump: 'Trump', sky: 'SKY' };

export const normalizeSearch = value => String(value ?? '').normalize('NFKC').toLowerCase()
  .replaceAll('ё', 'е').replace(/[‐‑‒–—]/g, '-').trim().replace(/\s+/g, ' ');

export function collectionName(value) {
  const name = String(value ?? '').trim().replace(/^laute\s+/i, '');
  const key = normalizeSearch(name);
  return Object.hasOwn(collections, key) ? collections[key] : name;
}

export const collectionKey = value => normalizeSearch(collectionName(value));

export function catalogRoute(filters = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value) params.set(key, value);
  }
  const query = params.toString();
  return query ? 'catalog?' + query : 'catalog';
}

// Prefixes cover common Russian/Kazakh inflections and catalog terms used across languages.
const categories = [
  ['kitchen', /\bkitchens?\b|кухн[а-я]*|кухон[а-я]*|ас\s*үй[а-яәіңғүұқөһ]*/gu],
  ['basin', /\b(basin|washbasin|vanity)\b|раковин[а-я]*|умывальник[а-я]*|қолжуғыш[а-яәіңғүұқөһ]*/gu],
  ['bath', /\b(bathtub|bath)\b|ванн[а-я]*/gu],
  ['shower system', /\b(shower\s+systems?|rain\s+shower)\b|душев[а-я]+\s+систем[а-я]*|тропическ[а-я]+\s+душ|душ\s+жүйес[іи]|душев[а-я]+\s+гарнитур[а-я]*/gu],
  ['shower cabin', /\b(shower\s+(cabin|enclosure)s?)\b|душев[а-я]+\s+кабин[а-я]*|душ\s+кабинасы/gu],
];
const finishes = [
  ['white', /\bwhite\b|бел[а-я]*|ақ/gu],
  ['grey', /\bgr[ae]y\b|сер(?:ый|ого|ая|ые|ом)|сұр/gu],
  ['bronze', /\bbronze\b|бронз[а-я]*|қола/gu],
  ['graphite', /\bgraphite\b|графит[а-я]*/gu],
  ['beige', /\bbeige\b|бежев[а-я]*|сарғыш/gu],
  ['gold', /\b(gold|golden)\b|золот[а-я]*|алтын/gu],
  ['black', /\bblack\b|черн[а-я]*|қара/gu],
  ['chrome', /\bchrome\b|хром[а-я]*/gu],
  ['satin', /\bsatin\b|сатин[а-я]*/gu],
  ['matte', /\b(matte|matt)\b|матов[а-я]*|күңгірт/gu],
];
const features = [
  ['filter', /\b(filter|filtered|purified)\b|фильтр[а-я]*|питьев[а-я]*|сүзгі[а-яәіңғүұқөһ]*/gu],
  ['pullout', /\b(pull[\s-]?out|pull[\s-]?down)\b|выдвиж(?:н|ен)[а-я]*|вытяжн[а-я]*/gu],
  ['flexible', /\bflexible\s+(spout|neck)\b|гибк[а-я]+\s+(?:высок[а-я]+\s+)?излив[а-я]*/gu],
  ['wall', /\bwall[\s-]?mount(?:ed)?\b|настенн[а-я]*|на\s+стен[ауеы]/gu],
  ['thermostat', /\bthermostat(?:ic)?\b|термостат[а-я]*/gu],
];
const stopWords = new Set('a an the for with and please show me find want need mixer mixers tap taps faucet faucets мне нужен нужна нужны ищу хочу покажи подбери предложи посоветуй пожалуйста найди вариант варианты модель модели кран краны для со с под в и или есть какой какие где смеситель смесителя смесители смесителей керек үшін араластырғыш'.split(' '));

const words = value => value.match(/[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*/gu) || [];
export const compactSku = value => normalizeSearch(value).replace(/[\s-]+/g, '');
const textOf = (...values) => values.map(normalizeSearch).filter(Boolean).join(' ');

export function parseCatalogQuery(value) {
  let remainder = normalizeSearch(value);
  const groups = [categories, finishes, features].map(group => group.reduce((chosen, [id, pattern]) => {
    if (!remainder.match(pattern)) return chosen;
    remainder = remainder.replace(pattern, ' ');
    return [...chosen, id];
  }, []));
  return {
    categories: groups[0], finishes: groups[1], features: groups[2],
    terms: words(remainder).filter(term => !stopWords.has(term))
  };
}

export function matchCatalogCriteria(products, criteria) {
  const matchesGroup = (definitions, requested, text) => requested.every(id =>
    text.match(definitions.find(([key]) => key === id)[1]));

  return products.filter(product => {
    const department = textOf(product.category || product.name);
    const finish = textOf(product.color, product.finish, product.name);
    const technical = textOf(product.name, product.subcategory, product.specs, product.extraSpecs, product.installType);
    if (!matchesGroup(categories, criteria.categories, department) ||
        !matchesGroup(finishes, criteria.finishes, finish) ||
        !matchesGroup(features, criteria.features, technical)) return false;

    const text = textOf(product.article, product.name, product.category, product.subcategory, product.collection,
      collectionName(product.collection), product.description, product.specs, product.extraSpecs,
      product.color, product.finish, product.material, product.installType, product.dimensions, product.purpose);
    return criteria.terms.every(term => text.includes(term));
  });
}

const latin = 'qwertyuiop[]asdfghjkl;\'zxcvbnm,.';
const cyrillic = 'йцукенгшщзхъфывапролджэячсмитьбю';
const switchLayout = text => Array.from(text, ch => latin.includes(ch) ? cyrillic[latin.indexOf(ch)]
  : cyrillic.includes(ch) ? latin[cyrillic.indexOf(ch)] : ch).join('');

const vocabulary = ('смеситель смесители кран черный черная кухни кухня кухонный раковины раковина ванны ванна душ душевая душевой душевые система кабина золото золотой графит сатин фильтр фильтром лейка картридж термостат хром латунь ' +
  'kitchen faucet mixer gold black graphite shower basin bathroom filter араластырғыш асүй алтын қара').split(' ');

// At most one insertion, deletion, substitution or adjacent transposition.
function near(a,b) {
  if (Math.abs(a.length-b.length)>1 || Math.min(a.length,b.length)<4) return false;
  let i=0;
  while (i<a.length && a[i]===b[i]) i++;
  if (a.length !== b.length) return a.length>b.length ? a.slice(i+1)===b.slice(i) : a.slice(i)===b.slice(i+1);
  return a.slice(i+1)===b.slice(i+1) ||
    (a[i]===b[i+1] && a[i+1]===b[i] && a.slice(i+2)===b.slice(i+2));
}

const cache = new WeakMap();
function fields(p) {
  if (!cache.has(p)) {
    const article = compactSku(p.article);
    const collection = collectionKey(p.collection);
    const name = textOf(p.name, p.collection, collection);
    const department = textOf(p.category, p.subcategory, p.name);
    cache.set(p,{ article, collection, name, department });
  }
  return cache.get(p);
}

export const hasStyleRequest = value => /современн|modern|заманауи/iu.test(value);
export const similarRequest = value => /похож|аналог|similar|ұқсас/iu.test(value);

function smartMatches(products, query) {
  const clean = query.replace(/не таңдау/gu,' ').replace(/(?<!\p{L})(?:подойд[её]т|подойдут|подходит|подходят|лучше|почему|что|как|какую|какая|выбрать|выбираю|посоветуете|небольш[а-я]*|маленьк[а-я]*|компактн[а-я]*|к|подключени[а-я]*|what|which|works?|suits?|should|choose|why|small|compact|best|water|is|my|a|i|қандай|қай|шағын|кішкентай|қолайлы|ұсынасыз|жарайды|таңдау|және|неге|сумен|бар)(?!\p{L})/gu,' ')
    .replace(/араластырғыш[а-яәіңғүұқөһ]*/gu,'араластырғыш')
    .replace(/душевые системы и гарнитуры/gu,'душевые системы')
    .replace(/бюджетные душевые кабины/gu,'душевые кабины')
    .replace(/ванна(?=\s+араластырғыш)/gu,'ванны')
    .replace(/современн[а-я]*|стил[а-я]*|\b(?:modern|style|a|in|i|looking|would|like|some|to)\b|заманауи|стильде|маған|керекші|покажите|порекомендуй|можно|купить|хотел[аи]?|подскажите/gu,' ')
    .replace(/латун[а-я]*|\bbrass\b|жез/gu,'латун')
    .replace(/нержавеющ[а-я]*\s+стал[а-я]*|\bstainless steel\b/gu,'нержавеющ')
    .replace(/картридж[а-я]*|\bcartridges?\b/gu,'картридж')
    .replace(/лейк[а-я]*|\bhandset\b/gu,'лейк')
    .replace(/(?:^|\s)душ(?:а|ем)?(?=\s|$)|\bshower\b(?!\s+(?:systems?|cabins?|enclosures?))/gu,' душ ');
  const mixer = /смесител|(?:^|\s)кран[а-я]*|\b(?:mixer|tap|faucet)s?\b|араластырғыш/u.test(clean);
  const criteria = parseCatalogQuery(clean);
  if (!mixer && /^(?:картридж(?:и)?|cartridges?)$/u.test(query)) {
    return products.filter(p=>/картридж|cartridge/u.test(normalizeSearch(p.category)));
  }
  if (!mixer && !Object.values(criteria).some(group=>group.length)) return [];
  const pool = mixer ? products.filter(p=>/смесител|mixer|faucet|араластырғыш/u.test(fields(p).department)) : products;
  const shower = criteria.terms.includes('душ');
  return matchCatalogCriteria(pool,criteria).filter(p=>
    (!shower || fields(p).department.includes('душ')) &&
    (!criteria.features.includes('filter') || hasFilterConnection(p)));
}

export function hasFilterConnection(product) {
  const text = textOf(product.name,product.subcategory,product.specs,product.extraSpecs);
  return !/без (?:подключения к )?фильтр|фильтр[а-я]*\s*[:—-]?\s*нет|не (?:поддерживает|предусмотрен)|without (?:a )?filter|no filter/u.test(text)
    && /(?:подключ[а-я]*|под|для|с)\s+(?:к\s+)?фильтр|фильтрованн[а-я]*\s+(?:вод|канал)|(?:filtered water|filter connection|with filter)|сүзгіге/u.test(text);
}

// Legacy LAUTE records predate the brand field.
export const productBrand = product => String(product.brand || '').trim().toUpperCase() || 'LAUTE';
// A60613K-302-6 → A60, A3101H → A31, AH315 → AH, NOVA103 → NOVA.
export function productCollection(product) {
  const name = String(product.collection ?? '').trim();
  const brand = productBrand(product);
  if (name && name.toUpperCase() !== brand && !/^laute master line$/i.test(name)) return name;

  const sku = String(product.article ?? '').normalize('NFKC').trim().toUpperCase().replace(/^А(?=\d)/, 'A');
  const code = sku.match(/^([A-ZА-ЯЁ]+)[ -]?(\d+)(?:[A-ZА-ЯЁ]*)(?:[-./_ ].*)?$/u);
  if (!code) return '';
  const [, prefix, digits] = code;
  if (prefix === brand) return '';
  if (digits.length >= 4 && digits.length <= 5) return prefix + digits.slice(0, 2);
  if (prefix.length > 1 && digits.length <= 3) return collectionName(prefix);
  return digits.length === 2 ? prefix + digits : '';
}

export function withProductCollection(product) {
  const collection = productCollection(product);
  return collection === product.collection ? product : { ...product, collection };
}

const priority = product => productBrand(product) === 'LAUTE' ? 0 : 1;

export function searchCatalog(products, value, mode = 'standard', context) {
  const query = normalizeSearch(value).slice(0,180);
  if (!query) return [...products].sort((a,b)=>priority(a)-priority(b));
  const smart = mode === 'smart';
  if (smart && similarRequest(query)) {
    const reference = products.find(p=>p.article === context);
    if (!reference?.category) return [];
    const weight = p => ['subcategory','collection','color','material'].reduce((sum,k,i)=>
      sum + (p[k] && p[k]===reference[k] ? 4-i : 0),0);
    return products.filter(p=>p !== reference && p.category===reference.category).sort((a,b)=>priority(a)-priority(b) || weight(b)-weight(a));
  }
  function ranked(input) {
    const terms = words(input);
    if (!terms.length) return [];
    const sku = compactSku(input);
    const semantic = new Set(smart ? smartMatches(products,input) : []);
    const matches = [];
    for (const product of products) {
      const {article,collection,name,department} = fields(product);
      let score = article && article===sku ? 100 : article?.startsWith(sku) ? 80
        : collection===input ? 70 : article?.includes(sku) || name.includes(input) ? 60
        : terms.length>1 && terms.every(term=>name.includes(term) || article.includes(term)) ? 50
        : semantic.has(product) ? 30 : 0;
      if (!score) continue;
      if (smart && hasStyleRequest(query) && hasStyleRequest(textOf(product.description,product.name,product.specs))) score+=8;
      if (semantic.has(product)) score+=terms.filter(term=>department.includes(term)).length;
      if (semantic.has(product) && /душ|shower/.test(input) && /душевые системы/.test(department)) score+=5;
      matches.push({product,score,rank:priority(product), exactSku:article === sku});
    }
    return matches.sort((a,b)=>a.rank-b.rank || Number(b.exactSku)-Number(a.exactSku) || b.score-a.score).map(match=>match.product);
  }
  const exact = ranked(query);
  if (exact.length || !smart) return exact;
  const swapped = switchLayout(query);
  const alternate = ranked(swapped);
  if (alternate.length) return alternate;
  const dictionary = [...new Set([...vocabulary, ...products.flatMap(p=>words(fields(p).collection))])];
  const corrected = words(query).map(token=>dictionary.includes(token) || stopWords.has(token) ? token
    : dictionary.find(word=>near(token,word)) || token).join(' ');
  if (corrected && corrected!==query) {
    const fuzzy = ranked(corrected);
    if (fuzzy.length) return fuzzy;
  }
  // Never guess a different model number or variant.
  const key = compactSku(query);
  return /\d/.test(key) ? products.filter(p=>{
    const sku = fields(p).article;
    return sku.replace(/\D/g,'')===key.replace(/\D/g,'') && near(sku,key);
  }).sort((a,b)=>priority(a)-priority(b)) : [];
}
