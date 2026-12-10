
import { local } from './settings.js';

const adminUrl = 'https://markpronenko7-cloud.github.io/laute/admin';
const requestType = { mixer: 'Сервис смесителя', cabin: 'Запчасть для кабины' };
const fileKind = { receipt: 'Чек', product: 'Общий вид изделия', issue: 'Неисправность', part: 'Деталь' };
const pendingEvents = new Set(['queued', 'sent', 'delivery_delayed', 'scheduled']);
const deliveredEvents = new Set(['delivered', 'opened', 'clicked']);
const failureEvents = new Set(['bounced', 'failed', 'complained', 'suppressed', 'canceled']);

export function emailBody(job, from) {
  const data = job.snapshot;
  const values = Object.entries(data.fields)
    .filter(([key]) => !['brand', 'otherBrand', 'reason', 'unknownModel'].includes(key))
    .map(([key, value]) => (data.labels[key] || key) + ': ' + value);
  const url = adminUrl + '?service_request=' + encodeURIComponent(job.request_id);
  return {
    from, to: [job.address],
    subject: local(data.country, 'ru') + ' — ' + requestType[job.type],
    text: [
      'LAUTE ' + job.number, 'Страна: ' + local(data.country, 'ru'), 'Тип: ' + requestType[job.type],
      'Язык формы: ' + data.lang, 'Канал: ' + local(data.channel_title, data.lang), 'Контакт: ' + data.contact,
      data.responsible && 'Ответственный: ' + data.responsible, job.fallback && 'Резервный маршрут',
      ...values, data.brand_name && 'Бренд: ' + data.brand_name,
      data.fields.unknownModel && 'Модель неизвестна',
      data.reason_title && 'Причина: ' + local(data.reason_title, data.lang),
      'Карточка заявки: ' + url,
      ...job.files.map(f => (fileKind[f.kind] || 'Файл') + ': ' + f.name + '\n' + url + '&service_file=' + encodeURIComponent(f.id))
    ].filter(Boolean).join('\n')
  };
}

export async function processEmail(job, env, fetcher = fetch) {
  const polling = job.action === 'poll';
  const apiKey = (polling && env('LAUTE_SERVICE_RESEND_STATUS_KEY')) || env('RESEND_API_KEY');
  const from = env('LAUTE_NOTIFICATION_FROM');
  if (!apiKey || !from) return { state: job.action === 'poll' ? 'waiting' : 'failed', detail: 'Почтовый сервис не настроен' };
  try {
    const response = await fetcher('https://api.resend.com/emails' + (polling ? '/' + encodeURIComponent(job.provider_id) : ''), {
      method: polling ? 'GET' : 'POST',
      signal: AbortSignal.timeout(12000),
      redirect: 'error',
      headers: { Authorization: 'Bearer ' + apiKey, ...(polling ? {} : {
        'Content-Type': 'application/json', 'Idempotency-Key': job.generation
      }) },
      body: polling ? undefined : JSON.stringify(emailBody(job, from))
    });
    if (!response.ok) return { state: polling ? 'waiting' : 'failed', detail: 'Почтовый сервис HTTP ' + response.status };
    const receipt = await response.json();
    if (!polling) return receipt.id
      ? { state: 'accepted', provider_id: receipt.id, detail: 'Принято почтовым сервисом' }
      : { state: 'failed', detail: 'Почтовый сервис не вернул идентификатор' };
    const status = receipt.last_event;
    if (deliveredEvents.has(status)) return { state: 'delivered', detail: 'Почтовый сервис подтвердил доставку на сервер получателя' };
    if (failureEvents.has(status)) return { state: 'failed', detail: 'Почтовый сервис: ' + status };
    return { state: 'waiting', detail: pendingEvents.has(status) ? status : 'Статус доставки неизвестен' };
  } catch {
    return { state: job.action === 'poll' ? 'waiting' : 'failed', detail: 'Нет ответа от почтового сервиса' };
  }
}
