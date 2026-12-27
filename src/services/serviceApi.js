
import { SUPABASE_CONFIG } from '../data/platformConfig.js';

async function serviceRequest(body, binary = false) {
  const { url, anonKey } = SUPABASE_CONFIG;
  const multipart = body instanceof FormData;
  const login = !multipart && ['cms_login','login'].includes(body.action);
  const send = (endpoint, timeout) => fetch(endpoint, {
    redirect: 'error',
    method: 'POST',
    signal: AbortSignal.timeout(timeout),
    headers: {
      apikey: anonKey,
      ...(multipart ? {} : { 'Content-Type': 'application/json' })
    },
    body: multipart ? body : JSON.stringify(body)
  });
  let response;
  try {
    response = await send(url + '/functions/v1/laute-service', multipart ? 120000 : login ? 12000 : 25000);
  } catch (error) {
    // Only the same Supabase project's function alias may receive a login retry.
    const project = /^https:\/\/([a-z0-9]+)\.supabase\.co$/.exec(url);
    if (!login || !project || !['TypeError','TimeoutError'].includes(error.name)) throw error;
    response = await send('https://' + project[1] + '.functions.supabase.co/laute-service', 25000);
  }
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
