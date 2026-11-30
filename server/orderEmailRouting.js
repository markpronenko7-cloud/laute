import { SUPABASE_CONFIG } from '../src/data/platformConfig.js';
import { resolveInquiryRecipient } from '../src/utils/inquiryRouting.js';

// Resolve from the same published CMS snapshot as the browser, never from
// order.routing.managerEmail supplied by a visitor or an old territory default.
export async function getOrderEmailRecipient(region) {
  const response = await fetch(`${SUPABASE_CONFIG.url}/rest/v1/laute_site_content?id=eq.published&select=data`, {
    headers: { apikey: SUPABASE_CONFIG.anonKey, Accept: 'application/json', 'Cache-Control': 'no-cache' },
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error('Не удалось проверить получателя заказа');
  const records = await response.json();
  if (!records?.[0]?.data) throw new Error('Опубликованные настройки недоступны');
  return resolveInquiryRecipient(records[0].data.inquiryRouting, 'order', region);
}
