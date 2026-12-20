import { tr } from '../../supabase/functions/laute-service/settings.js';

// Only external observations, no model-specific repairs.
// https://solutions.moen.com/Article_Library/Bathroom_Faucet%3A_Dripping_From_The_Spout
// https://solutions.moen.com/Article_Library/Bathroom_Faucet%3A_Leaking_Around_the_Handle_of_the_Faucet
// https://solutions.moen.com/FAQ%27s/FAQ%27s-Troubleshooting/General/Low_water_flow_from_spout-_BOTH_hot_and_cold_water_on_sink_faucets
// https://resources.kohler.com/webassets/kpna/catalog/pdf/en/1472438-2.pdf
// Shared checks concern visible symptoms only, never disassembly or parts selection.
// https://solutions.moen.com/Article_Library/Shower_Faucet%3A_Low_Flow-Standard_Valve
// https://www.blanco.com/int/sinks/advisor/cleaning-and-care-of-dark-steel/
// https://19january2017snapshot.epa.gov/www3/watersense/docs/detect-and-chase-down-checklist.pdf
const hose = {
  label: tr('Течёт шланг', 'Шлангтан су ағады', 'Leaking hose'),
  cause: tr('Вода может идти из соединения или через повреждённую оболочку.', 'Су қосылған жерден немесе зақымдалған қабықтан ағуы мүмкін.', 'Water may escape at a joint or through a damaged hose.'),
  check: tr('Прекратите пользоваться душем. С сухого места посмотрите, где остались капли. Не подтягивайте гайки.', 'Душты қолдануды тоқтатыңыз. Құрғақ жерден тамшы қалған тұсты қараңыз. Сомынды бұрамаңыз.', 'Stop using the shower. From a dry spot, look for drops at either end or along the hose. Leave the fittings alone.'),
  help: tr('Попросите сантехника проверить шланг и соединения до следующего использования.', 'Қайта қолданар алдында шланг пен қосылыстарды сантехникке тексертіңіз.', 'Have a plumber inspect the hose and joints before using it again.')
};
const spray = {
  label: tr('Струи бьют в стороны', 'Су жан-жаққа шашырайды', 'Uneven spray'),
  cause: tr('Отдельные отверстия могут быть закрыты налётом.', 'Кейбір тесіктерді қақ бітеп қалуы мүмкін.', 'Deposits may block some openings.'),
  check: tr('При выключенной воде осмотрите выходные отверстия. Не прочищайте их иглой и не разбирайте насадку.', 'Су өшірулі кезде тесіктерді қараңыз. Инемен тазаламаңыз, саптаманы бөлшектемеңіз.', 'With the water off, look at the openings. Avoid pins and leave the fitting assembled.'),
  help: tr('Сверьте уход с инструкцией к изделию. Если видны повреждения или струя не выравнивается, обратитесь в сервис.', 'Күтім нұсқаулығын қараңыз. Зақым болса немесе су әлі шашыраса, сервиске жүгініңіз.', 'Check the care guide. Contact service if there is visible damage or the spray stays uneven.')
};
const showerFlow = {
  label: tr('Слабый напор', 'Су қысымы төмен', 'Weak flow'),
  cause: tr('Поток может быть ограничен в лейке или на участке подачи воды.', 'Су ағыны душ басында немесе су құбырында шектелуі мүмкін.', 'Flow may be restricted at the shower head or in the water supply.'),
  check: tr('Вспомните, изменился ли напор у других кранов. При выключенной воде осмотрите шланг на перегибы и лейку на налёт.', 'Басқа крандардағы қысым өзгерді ме? Суды өшіріп, шлангтың бүгілген жері мен душ басындағы қақты тексеріңіз.', 'Has flow changed at other taps too? With the water off, look for kinks in the hose or scale on the head.'),
  help: tr('Если слабый напор только в душе, сообщите мастеру, какая лейка затронута. Если везде, уточните у поставщика воды.', 'Тек душта болса, маманға қай душ басы екенін айтыңыз. Барлық жерде болса, су жеткізушіге хабарласыңыз.', 'If only the shower is affected, tell a plumber which head has low flow. Otherwise check with your water supplier.')
};

export const diagnostics = {
  mixer: {
    flow: {
      label: tr('Слабый напор', 'Су қысымы төмен', 'Weak flow'),
      cause: tr('Напор мог снизиться во всём доме. Если проблема только здесь, на конце излива мог скопиться налёт.',
        'Үйдегі су қысымы төмендеген болуы мүмкін. Тек осы жерде болса, шүмек ұшына қақ жиналған болуы ықтимал.',
        'Pressure may be low throughout your home. If only this faucet is affected, scale may be blocking the outlet.'),
      check: tr('Сравните напор холодной воды с другим краном. Посмотрите, нет ли налёта на конце излива. Ничего не откручивайте.',
        'Басқа крандағы суық су қысымымен салыстырыңыз. Шүмек ұшында қақ бар-жоғын қараңыз. Ештеңені бұрап шешпеңіз.',
        'Compare the cold water flow at another faucet. Look for scale at the spout tip without unscrewing anything.'),
      help: tr('Если напор остаётся слабым только здесь, обратитесь в сервис. Если везде — уточните причину у поставщика воды.',
        'Қысым тек осы жерде төмен болып қалса, сервиске жүгініңіз. Барлық жерде төмен болса, су жеткізушіге хабарласыңыз.',
        'If flow stays weak at this faucet alone, contact service. If all taps are affected, check with your water supplier.')
    },
    drip: {
      label: tr('Капает из излива', 'Шүмектен су тамады', 'Dripping spout'),
      cause: tr('После закрытия из излива могут выйти остатки воды. Если капли идут постоянно, смеситель может не полностью перекрывать воду.',
        'Кранды жапқанда шүмекте қалған су тамуы мүмкін. Су тоқтамай тамса, араластырғыш суды толық жаппауы ықтимал.',
        'Water left in the spout may drain after you turn the tap off. A steady drip can mean the valve is not sealing fully.'),
      check: tr('Закройте кран без усилия. Понаблюдайте, становятся ли капли реже и прекращаются ли совсем.',
        'Кранды күш салмай жабыңыз. Тамшылар сиреп, толық тоқтай ма, соны бақылаңыз.',
        'Turn off the tap gently. Watch whether the drips slow down and stop completely.'),
      help: tr('Если вода продолжает капать или течь струёй, обратитесь в сервис. Не затягивайте ручку сильнее.',
        'Су тама берсе немесе ағып тұрса, сервиске жүгініңіз. Тұтқаны күшпен бұрамаңыз.',
        'If dripping continues or water keeps running, contact service. Do not force the handle.')
    },
    handle: {
      label: tr('Течёт у ручки', 'Тұтқа түбінен су ағады', 'Leak around the handle'),
      cause: tr('Вода у ручки может быть следом от брызг или признаком протечки внутри смесителя.',
        'Тұтқаға су шашырауы немесе араластырғыштың ішінен су ағуы мүмкін.',
        'Moisture around the handle may be splashed water or a sign of an internal leak.'),
      check: tr('Закройте кран. Посмотрите, откуда выступает вода, не снимая ручку и не открывая кран снова.',
        'Кранды жабыңыз. Тұтқаны шешпей және кранды қайта ашпай, су қай жерден шығатынын қараңыз.',
        'Turn the tap off. Look for the source of the water without removing the handle or reopening the tap.'),
      help: tr('Если из-под ручки сочится вода, не пользуйтесь смесителем до осмотра мастером. При сильной течи вызовите аварийную службу.',
        'Тұтқа астынан су шықса, шебер тексергенше араластырғышты қолданбаңыз. Су қатты ақса, апаттық қызметті шақырыңыз.',
        'If water seeps from under the handle, stop using the faucet until a technician checks it. For a major leak, call an emergency plumber.')
    }
  },
  cabin: {
    slide: {
      label: tr('Дверь заедает', 'Есік кептеледі', 'Door sticks'),
      cause: tr('Движению двери могут мешать мусор в направляющей или перекос створки.',
        'Есіктің жүруіне бағыттауыштағы қоқыс немесе есіктің қисаюы кедергі келтіруі мүмкін.',
        'Debris in the track or a misaligned panel can keep the door from sliding smoothly.'),
      check: tr('Не двигайте дверь силой. Снаружи осмотрите направляющую и зазор под дверью. Обратите внимание, не касается ли стекло поддона.',
        'Есікті күшпен қозғамаңыз. Бағыттауыш пен есік астындағы саңылауды сыртынан қарап, әйнек тұғырға тиіп тұр ма, тексеріңіз.',
        'Do not force the door. From outside, look along the track and check whether the glass touches the tray.'),
      help: tr('Если дверь заедает или стоит неровно, не пользуйтесь кабиной до осмотра монтажником. Не регулируйте ролики сами.',
        'Есік кептелсе немесе қисайса, орнатушы тексергенше кабинаны қолданбаңыз. Роликтерді өзіңіз реттемеңіз.',
        'If the door sticks or sits unevenly, stop using the enclosure until the installer inspects it. Do not adjust the rollers yourself.')
    },
    leak: {
      label: tr('Вода на полу', 'Еденде су бар', 'Water on the floor'),
      cause: tr('Вода может выходить через щель между дверями или через стык поддона со стеной.',
        'Су есіктер арасындағы саңылаудан немесе тұғыр мен қабырға түйіскен жерден шығуы мүмкін.',
        'Water may escape through a gap between the doors or along the joint between the tray and the wall.'),
      check: tr('Выключите душ. С сухого места посмотрите, откуда тянется мокрый след. Не включайте воду для проверки.',
        'Душты өшіріңіз. Құрғақ жерден су ізінің қайдан басталатынын қараңыз. Тексеру үшін суды қайта қоспаңыз.',
        'Turn off the shower. From a dry spot, look for the start of the wet trail. Keep the water off while checking.'),
      help: tr('Если вода выходит за пределы кабины, прекратите использование и обратитесь к монтажнику. Не наносите герметик самостоятельно.',
        'Кабина сыртына су ақса, оны қолдануды тоқтатып, орнатушыға хабарласыңыз. Герметикті өзіңіз жақпаңыз.',
        'If water escapes the enclosure, stop using it and contact the installer. Do not apply sealant yourself.')
    },
    gap: {
      label: tr('Двери не сходятся', 'Есіктер толық жабылмайды', 'Doors do not meet'),
      cause: tr('Зазор может появиться из-за смещения уплотнителя или перекоса одной из дверей.',
        'Тығыздағыш жылжыса немесе есіктің бірі қисайса, саңылау пайда болуы мүмкін.',
        'A seal may have shifted, or one of the doors may be out of alignment.'),
      check: tr('Не прижимая двери друг к другу, посмотрите, одинаков ли зазор сверху и снизу и ровно ли лежат уплотнители.',
        'Есіктерді бір-біріне қыспай, жоғарғы және төменгі саңылау бірдей ме, тығыздағыштар түзу ме, қараңыз.',
        'Without pushing the doors together, compare the gap at the top and bottom and look for uneven seals.'),
      help: tr('Если щель остаётся, приостановите использование и вызовите монтажника. Не снимайте двери или уплотнители.',
        'Саңылау қалса, кабинаны қолдануды тоқтатып, орнатушыны шақырыңыз. Есіктерді де, тығыздағыштарды да шешпеңіз.',
        'If the gap remains, stop using the enclosure and call the installer. Leave the doors and seals in place.')
    }
  },
  shower: { flow: showerFlow, spray, hose },
  sink: {
    drain: {
      label: tr('Вода не уходит', 'Су кетпейді', 'Slow or blocked drain'),
      cause: tr('Слив может быть перекрыт пробкой или остатками пищи.', 'Су ағатын тесікті тығын немесе тағам қалдығы жауып қалуы мүмкін.', 'A stopper or food debris may obstruct the drain.'),
      check: tr('Не добавляйте воду. Посмотрите, закрыта ли пробка, виден ли мусор на решётке. Не трогайте слив и не смешивайте чистящие средства.', 'Су қоспаңыз. Тығын жабық па, торда қоқыс бар ма, қараңыз. Суағарға тимеңіз, тазартқыштарды араластырмаңыз.', 'Stop adding water. Look for a closed stopper or debris on the grate. Leave the drain alone and never mix cleaners.'),
      help: tr('Если вода стоит или возвращается, вызовите сантехника. Сообщите, использовали ли вы средство для труб.', 'Су тұрып қалса немесе кері ақса, сантехник шақырыңыз. Құбыр тазартқыш қолдансаңыз, айтыңыз.', 'Call a plumber if water stands or backs up. Mention any drain cleaner already used.')
    },
    stain: {
      label: tr('Белые пятна', 'Ақ дақтар', 'White spots'),
      cause: tr('После высыхания капель могут оставаться минеральные следы.', 'Су кепкенде минералды дақтар қалуы мүмкін.', 'Drying droplets may leave mineral marks.'),
      check: tr('Если поверхность целая, протрите небольшой участок мягкой влажной тканью и вытрите насухо. Избегайте абразивов.', 'Беті бүтін болса, кішкене бөлігін жұмсақ дымқыл шүберекпен сүртіп, құрғатыңыз. Абразив қолданбаңыз.', 'On an intact surface, wipe a small area with a soft damp cloth and dry it. Avoid abrasives.'),
      help: tr('Если пятно осталось, уточните материал мойки и допустимый уход у производителя.', 'Дақ кетпесе, өндірушіден материал мен күтім тәсілін нақтылаңыз.', 'If marks remain, ask the manufacturer about care for your specific sink material.')
    },
    leak: {
      label: tr('Под мойкой мокро', 'Раковина асты су', 'Water under the sink'),
      cause: tr('Вода может стекать с борта мойки или из соединений под ней.', 'Су раковина жиегінен немесе астындағы қосылыстардан ағуы мүмкін.', 'Water may run down from the rim or from a connection below.'),
      check: tr('Не пользуйтесь мойкой. С сухого места отметьте, где видна влага. Не прикасайтесь к трубам и электроприборам.', 'Раковинаны қолданбаңыз. Құрғақ жерден ылғалдың орнын қараңыз. Құбыр мен электр құрылғыларына тимеңіз.', 'Stop using the sink. From a dry spot, note where moisture is visible. Do not touch pipes or appliances.'),
      help: tr('До осмотра сантехником не включайте воду для проверки. При затоплении вызовите аварийную службу.', 'Сантехник келгенше суды тексеру үшін ашпаңыз. Су басса, апаттық қызмет шақырыңыз.', 'Keep the water off until a plumber inspects it. Call emergency maintenance if flooding occurs.')
    }
  },
  bidet: { hose, flow: showerFlow, spray },
  aerator: { spray }
};
diagnostics.aerator.flow = diagnostics.mixer.flow;

export const guideCopy = {
  shower: tr('Душевая система', 'Душ жүйесі', 'Shower system'),
  sink: tr('Кухонная мойка', 'Асүй раковинасы', 'Kitchen sink'),
  bidet: tr('Гигиенический душ', 'Гигиеналық душ', 'Bidet shower'),
  aerator: tr('Аэратор', 'Аэратор', 'Aerator'),
  prompt: tr('Опишите проблему своими словами', 'Мәселені өз сөзіңізбен сипаттаңыз', 'Describe the problem in your own words'),
  example: tr('Капает из крана', 'Краннан су тамады', 'My tap keeps dripping'),
  find: tr('Найти решение', 'Шешім табу', 'Find a solution'),
  local: tr('Проверка на устройстве, без отправки данных', 'Деректер жіберілмейді, тексеру құрылғыда өтеді', 'Checked on this device. Nothing is sent.'),
  clarify: tr('Уточните изделие и выберите один признак ниже.', 'Бұйымды нақтылап, төменде бір белгісін таңдаңыз.', 'Confirm the product and select one symptom below.'),
  unknown: tr('Точного совпадения нет. Выберите признак ниже или обратитесь к специалисту. Не разбирайте изделие.', 'Нақты сәйкестік жоқ. Төменде белгіні таңдаңыз немесе маманға жүгініңіз. Бұйымды бөлшектемеңіз.', 'No exact match. Choose a symptom below or ask a professional. Do not dismantle the product.'),
  danger: tr('Прекратите использование. Не касайтесь повреждённых деталей и электроприборов. Отойдите в безопасное место и вызовите специалиста. При непосредственной опасности вызовите экстренную службу.', 'Қолдануды тоқтатыңыз. Зақымдалған бөлшектер мен электр құрылғыларына тимеңіз. Қауіпсіз жерге барып, маман шақырыңыз. Қауіп төнсе, жедел қызмет шақырыңыз.', 'Stop use. Do not touch damaged parts or electrical equipment. Move to safety and call a professional. In immediate danger, call emergency services.')
};

// A symptom must be supported for the named product. Ambiguous phrases stay interactive.
export function matchDiagnostic(input) {
  const text = input.toLowerCase().replaceAll('ё', 'е').replace(/[^\p{L}\d]+/gu, ' ').trim();
  if (/(?:^| )ток(?:ом|а| |$)|электр|розетк|затоп|залива|прорвал|кипят|ожог|обжига|тресну|трещин|разбил|оскол|скол(?: |$)|су бас|жарықш|сынды|күйік|electric|shock|flood|burst|scald|broken glass|crack|shatter/.test(text)) return { notice: 'danger' };
  if (/не (кап|теч|заеда|подтека|слаб)|без протеч|no (leak|drip)|not (leak|drip)|тамбай|ақпайды|разобра|ремонт|разбор|replace|disassembl|бөлшекте/.test(text)) return { notice: 'unknown' };

  const cabin = /кабин|огражден|душев[^ ]* двер|есік.*душ|enclosure|shower door|cubicle/.test(text);
  const bidet = /гигиен|биде|bidet|гигиеналық/.test(text);
  const names = {
    cabin, bidet,
    aerator: /аэратор|aerator/.test(text),
    mixer: /смесител|(?:^| )кран|излив|гусак|араластырғыш|шүмек|faucet|mixer|\btap\b/.test(text),
    sink: /мойк|мойц|раковин|sink/.test(text),
    shower: !cabin && !bidet && /душ|лейк|shower/.test(text)
  };
  const products = Object.keys(names).filter(key => names[key]);
  const wet = /теч|текут|потек|кап[ае]|вода (?:под|на полу)|под (?:мойкой|раковиной) вода|луж|мокр|сочит|протек|астында су|тамад|ағад|су бар|leak|drip|wet|puddle|water on|water under/.test(text);
  const handle = /ручк|рычаг|вентил|тұтқа|handle|lever/.test(text);
  const symptoms = {
    flow: /слаб.*(?:напор|стру|вода|теч|поток)|(?:вода|напор|струя|поток).*слаб|маленьк.*напор|упал.*напор|напор.*(упал|низк|плох)|низк.*давлен|еле (идет|теч)|қысым.*төмен|әлсіз|weak.*(?:water|flow|pressure|spray|stream)|low (?:water )?(pressure|flow)|poor flow/.test(text),
    spray: /брызг|в стороны|крив.*стру|шашыра|uneven|sideways|sprays everywhere|irregular spray/.test(text),
    drain: /не (уходит|сливает)|вода стоит|плохо (уходит|сливает)|медленно.*(слив|уходит)|засор|стоит вода|су кетп|бітел|slow.*drain|drains slowly|won t drain|not draining|clog|blocked drain/.test(text),
    stain: /бел.*пят|пят.*бел|налет|ақ дақ|white (spots|marks)|limescale/.test(text),
    gap: /не (сход|закрыв|прилег)|щель|зазор|жабылма|gap|don t meet|won t close/.test(text),
    slide: /заеда|заклин|застря|не открыв|туго|кептел|stuck|stick|jam/.test(text),
    handle: handle && wet,
    drip: !handle && !/шланг|hose/.test(text) && /кап[ае]|тамад|drip/.test(text),
    hose: wet && /шланг|hose/.test(text),
    leak: wet && /на полу|из (?:душевой )?кабин|под (мойк|раковин)|еденде|асты|floor|under.*sink/.test(text)
  };
  if (products.length !== 1) return { notice: products.length || wet || Object.values(symptoms).some(Boolean) ? 'clarify' : 'unknown' };
  const product = products[0];
  const matches = Object.keys(diagnostics[product]).filter(key => symptoms[key]);
  if (matches.length === 1 && !(wet && !/еле теч|слабо теч/.test(text) && !['leak','hose','drip','handle'].includes(matches[0]))) return { product, symptom: matches[0] };
  return { product, notice: matches.length || wet || Object.values(symptoms).some(Boolean) ? 'clarify' : 'unknown' };
}
