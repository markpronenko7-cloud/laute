
import { tr } from '../../supabase/functions/laute-service/settings.js';

export const serviceCopy = {
  title: tr('Первый цифровой сервисный центр LAUTE', 'LAUTE алғашқы цифрлық сервис орталығы', 'LAUTE First Digital Service Center'),
  intro: tr(
    'Здесь можно обратиться в сервис по смесителю или уточнить наличие и цену запчасти для душевой кабины.',
    'Мұнда араластырғыш бойынша сервиске жүгінуге немесе душ кабинасы бөлшегінің бағасы мен бар-жоғын білуге болады.',
    'Request service for a faucet or check the price and availability of a shower enclosure part.'
  ),
  country: tr('В какой стране вы обращаетесь в сервис?', 'Сервиске қай елде жүгінесіз?', 'Which country are you requesting service in?'),
  prepare: tr('Что подготовить для обращения', 'Өтініш беру үшін не дайындау керек', 'What to have ready'),
  mixerTip: tr(
    'Сфотографируйте смеситель целиком. Если есть протечка, покажите на фото, где появляется вода.',
    'Араластырғышты толық суретке түсіріңіз. Су ақса, суретте қай жерден ағатынын көрсетіңіз.',
    'Take a photo of the whole faucet. If it leaks, show where the water appears.'
  ),
  cabinTip: tr(
    'Снимите деталь крупным планом и покажите, где она крепится. Если знаете модель кабины, запишите её.',
    'Бөлшекті жақыннан суретке түсіріп, бекітілетін жерін көрсетіңіз. Кабина моделін білсеңіз, жазып алыңыз.',
    'Take a close-up of the part and show where it fits. Note the enclosure model if you know it.'
  ),
  product: tr('Выберите изделие', 'Бұйымды таңдаңыз', 'Select your product'),
  mixer: tr('Смеситель', 'Араластырғыш', 'Faucet'),
  cabin: tr('Душевая кабина', 'Душ кабинасы', 'Shower enclosure'),
  mixerSummary: tr('Гарантия и обращение в сервис', 'Кепілдік және сервистік өтініш', 'Warranty and service requests'),
  cabinSummary: tr('Вопросы монтажа и запчастей', 'Орнату және қосалқы бөлшектер', 'Installation guidance and spare parts'),
  parts: tr('Нужна запчасть? Уточнить наличие и цену', 'Қосалқы бөлшек керек пе? Бағасы мен бар-жоғын біліңіз', 'Need a spare part? Check price and availability'),
  warranty: tr('Условия гарантии на смесители', 'Араластырғыштардың кепілдік шарттары', 'Faucet warranty terms'),
  warrantyPending: tr(
    'Условия для этой страны ещё не опубликованы. Проверьте гарантийный талон вашей модели.',
    'Бұл елдің кепілдік шарттары әлі жарияланбаған. Моделіңіздің кепілдік талонын қараңыз.',
    'Warranty terms for this country have yet to be published. Check the warranty card for your model.'
  ),
  warrantyText: tr(
    'Гарантия покрывает производственные дефекты и дефекты материалов в пределах срока, указанного в талоне. Сохраните чек, талон и по возможности упаковку. Механические повреждения при неправильном монтаже и повреждения от агрессивных чистящих средств исключены.',
    'Кепілдік талонда көрсетілген мерзімде өндірістік және материал ақауларына қолданылады. Түбіртекті, талонды және мүмкін болса қаптаманы сақтаңыз. Қате орнатудан немесе агрессивті тазартқыштардан болған зақым кепілдікке кірмейді.',
    'The warranty covers manufacturing and material defects during the period stated on the warranty card. Keep your receipt, warranty card and packaging where possible. Damage caused by improper installation or harsh cleaning products is excluded.'
  ),
  reply: tr('Куда вам ответить?', 'Сізге қайда жауап берейік?', 'Where should we reply?'),
  contact: tr('Контакт для ответа', 'Жауап алуға арналған байланыс дерегі', 'Contact for reply'),
  select: tr('Выберите вариант', 'Нұсқаны таңдаңыз', 'Select an option'),
  other: tr('Другой / не знаю', 'Басқа / білмеймін', 'Other / I don’t know'),
  otherBrand: tr('Название бренда, если известно', 'Белгілі болса, бренд атауы', 'Brand name, if known'),
  unknown: tr('Не знаю модель', 'Моделін білмеймін', 'I don’t know the model'),
  fileLimits: tr('До {count} файлов по {mb} МБ, всего до 30 МБ. Форматы: {types}.', '{count} файлға дейін, әрқайсысы {mb} МБ, барлығы 30 МБ дейін. Пішімдері: {types}.', 'Up to {count} files, {mb} MB per file and 30 MB total. Formats: {types}.'),
  addFiles: tr('Добавить файлы', 'Файл қосу', 'Add files'),
  remove: tr('Удалить', 'Өшіру', 'Remove'),
  filePurpose: tr('Что на файле', 'Файлда не бар', 'What this file shows'),
  receipt: tr('Чек', 'Түбіртек', 'Receipt'),
  overview: tr('Общий вид изделия', 'Бұйымның жалпы көрінісі', 'Product overview'),
  issue: tr('Неисправность', 'Ақау', 'Issue'),
  sending: tr('Отправляем…', 'Жіберілуде…', 'Sending…'),
  loading: tr('Загружаем настройки сервиса…', 'Сервис баптаулары жүктелуде…', 'Loading service settings…'),
  tryAgain: tr('Попробовать снова', 'Қайта көру', 'Try again'),
  closed: tr('Приём онлайн-заявок пока закрыт.', 'Онлайн өтініштерді қабылдау әзірге жабық.', 'Online requests are currently closed.'),
  number: tr('Номер заявки', 'Өтініш нөмірі', 'Request number'),
  another: tr('Новая заявка', 'Жаңа өтініш', 'New request'),
  draft: tr('Начать новое обращение', 'Жаңа өтініш бастау', 'Start a new request'),
  required: tr('Заполните это поле.', 'Бұл өрісті толтырыңыз.', 'Complete this field.'),
  length: tr('Сократите введённый текст.', 'Енгізілген мәтінді қысқартыңыз.', 'Shorten the text in this field.'),
  date: tr('Укажите действительную дату покупки.', 'Сатып алудың дұрыс күнін көрсетіңіз.', 'Enter a valid purchase date.'),
  channel: tr('Выберите доступный канал ответа.', 'Қолжетімді жауап арнасын таңдаңыз.', 'Choose an available contact method.'),
  contactError: tr('Проверьте контакт для выбранного канала.', 'Таңдалған арнаның байланыс дерегін тексеріңіз.', 'Check the contact details for the selected method.'),
  countryError: tr('Выберите доступную страну.', 'Қолжетімді елді таңдаңыз.', 'Choose an available country.'),
  files_count: tr('Проверьте количество файлов.', 'Файлдар санын тексеріңіз.', 'Check the number of files.'),
  files_size: tr('Размер файла или общий объём превышает лимит.', 'Файл өлшемі немесе жалпы көлем шектен асты.', 'The file or total size exceeds the limit.'),
  files_type: tr('Этот формат файла не поддерживается.', 'Бұл файл пішіміне қолдау көрсетілмейді.', 'This file format is unsupported.'),
  model_photo: tr('Добавьте фото и отметьте его как «Общий вид изделия».', 'Фото қосып, «Бұйымның жалпы көрінісі» деп белгілеңіз.', 'Attach a photo and mark it as “Product overview”.'),
  stale: tr('Настройки изменились. Проверьте форму и повторите отправку.', 'Баптаулар өзгерді. Пішінді тексеріп, қайта жіберіңіз.', 'Settings changed. Review the form and submit again.'),
  brand: tr('Выберите бренд из обновлённого списка.', 'Жаңартылған тізімнен бренд таңдаңыз.', 'Choose a brand from the updated list.'),
  reason: tr('Выберите причину из обновлённого списка.', 'Жаңартылған тізімнен себеп таңдаңыз.', 'Choose a reason from the updated list.'),
  rate: tr('Слишком много попыток. Попробуйте через 15 минут.', 'Әрекет саны тым көп. 15 минуттан кейін қайталаңыз.', 'Too many attempts. Try again in 15 minutes.'),
  duplicate_conflict: tr('Заявка с этим номером отправки уже принята. Восстановите прежние данные для повтора или начните новую заявку.', 'Осы жіберу нөмірі бар өтініш қабылданған. Қайталау үшін алдыңғы деректерді қалпына келтіріңіз немесе жаңа өтініш бастаңыз.', 'A request using this submission ID has already been accepted. Restore the previous details to retry it, or start a new request.'),
  unavailable: tr('Не удалось отправить заявку. Данные сохранены в форме. Попробуйте снова.', 'Өтініш жіберілмеді. Деректер пішінде сақталды. Қайталап көріңіз.', 'The request could not be sent. Your details are still in the form. Please try again.'),
  loadError: tr('Не удалось загрузить настройки сервиса.', 'Сервис баптаулары жүктелмеді.', 'Service settings could not be loaded.')
};
