
import { SUPABASE_CONFIG } from '../data/platformConfig.js';

async function serviceRequest(body, binary = false) {
  const { url, anonKey } = SUPABASE_CONFIG;
  const multipart = body instanceof FormData;
  const response = await fetch(url + '/functions/v1/laute-service', {
    method: 'POST',
    signal: AbortSignal.timeout(multipart ? 120000 : 25000),
    headers: {
      apikey: anonKey,
      ...(multipart ? {} : { 'Content-Type': 'application/json' })
    },
    body: multipart ? body : JSON.stringify(body)
  });
  if (binary && response.ok) return response.blob();
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.error) {
    const error = new Error(result.error || 'unavailable');
    error.code = result.error || 'unavailable';
    error.field = result.field;
    throw error;
  }
  return result;
}

export const serviceApi = (action, data = {}, token = null, binary = false) =>
  serviceRequest({ action, data, token }, binary);

export function submitService(input, entries) {
  const body = new FormData();
  body.set('payload', JSON.stringify(input));
  for (const { file, kind } of entries) {
    body.append('file', file);
    body.append('kind', kind);
  }
  return serviceRequest(body);
}
