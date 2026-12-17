import { tr } from '../../supabase/functions/laute-service/settings.js';

// Only external observations, no model-specific repairs.
// https://solutions.moen.com/Article_Library/Bathroom_Faucet%3A_Dripping_From_The_Spout
// https://solutions.moen.com/Article_Library/Bathroom_Faucet%3A_Leaking_Around_the_Handle_of_the_Faucet
// https://solutions.moen.com/FAQ%27s/FAQ%27s-Troubleshooting/General/Low_water_flow_from_spout-_BOTH_hot_and_cold_water_on_sink_faucets
// https://resources.kohler.com/webassets/kpna/catalog/pdf/en/1472438-2.pdf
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
  }
};
