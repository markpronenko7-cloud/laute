
import { Buffer } from 'node:buffer';
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { defaults, maxBytes, publicSettings, settingsError } from './settings.js';
import { ServiceError, sniffType, uuid, validateSubmission } from './validation.js';
import { processEmail } from './delivery.js';

const derive = promisify(scrypt);
const scryptOptions = { N: 32768, r: 8, p: 1, maxmem: 40 * 1024 * 1024 };
const bytes = n => randomBytes(n).toString('hex');
const hash = value => createHash('sha256').update(value).digest('hex');
const bucket = 'laute-service-private';
const passwordPattern = /^svc-([a-f0-9]{16})-[a-f0-9]{32}$/;
const safeFilename = name => Array.from(name.replace(/[\x00-\x1f\x7f/\\]/g, '_')).slice(0, 130).join('') || 'attachment';
const authenticatedActions = new Set([
  'session', 'logout', 'config', 'history', 'list', 'detail', 'attachment', 'request_options',
  'update_request', 'retry', 'brands', 'save_brand', 'save_staff', 'save_draft', 'publish', 'import_sheet'
]);
const notEmpty = (value, fallback) => value && Object.keys(value).length ? value : fallback;
const declaredMime = file => file.type === 'image/heif' ? 'image/heic' : file.type;

async function deriveSecret(password, salt) {
  return (await derive(password, salt, 64, scryptOptions)).toString('hex');
}

async function bodyWithLimit(request, limit) {
  if (Number(request.headers.get('content-length')) > limit) throw new ServiceError('files_size', 'files', 413);
  let length = 0;
  let exceeded = false;
  const stream = request.body?.pipeThrough(new TransformStream({
    transform(chunk, controller) {
      length += chunk.byteLength;
      if (length > limit) {
        exceeded = true;
        controller.error(new Error('Body too large'));
      } else controller.enqueue(chunk);
    }
  }));
  const response = new Response(stream, { headers: { 'Content-Type': request.headers.get('content-type') || '' } });
  try {
    return await (request.headers.get('content-type')?.startsWith('multipart/form-data') ? response.formData() : response.json());
  } catch {
    throw exceeded ? new ServiceError('files_size', 'files', 413) : new ServiceError('invalid');
  }
}

async function readFiles(data) {
  const sources = data.getAll('file');
  const kinds = data.getAll('kind');
  if (sources.length !== kinds.length || sources.length > 8) throw new ServiceError('files_count', 'files');
  return await Promise.all(sources.map(async (file, i) => {
    if (!(file instanceof File) || file.size < 1 || file.size > 20 * 1048576) throw new ServiceError('files_size', 'files');
    const mime = sniffType(new Uint8Array(await file.slice(0, 256).arrayBuffer()));
    if (!mime || (declaredMime(file) && declaredMime(file) !== 'application/octet-stream' && declaredMime(file) !== mime))
      throw new ServiceError('files_type', 'files');
    return { file, kind: kinds[i], name: safeFilename(file.name), type: mime, size: file.size };
  }));
}

async function fingerprint(input, files) {
  const pieces = await Promise.all(files.map(async ({ file, ...meta }) => {
    const h = createHash('sha256');
    for await (const chunk of file.stream()) h.update(chunk);
    return { ...meta, sha256: h.digest('hex') };
  }));
  const fields = Object.fromEntries(Object.entries(input.fields || {}).sort(([a],[b]) => a.localeCompare(b)));
  return hash(JSON.stringify([input.country, input.type, input.channel, input.contact, fields, pieces]));
}

export function createServiceHandler(env, fetcher = fetch) {
  const project = env('SUPABASE_URL');
  const adminKey = env('SUPABASE_SERVICE_ROLE_KEY');
  const credentials = { apikey: adminKey, Authorization: 'Bearer ' + adminKey };
  const rpc = async (action, data = {}, token = null, endpoint = 'laute_service_rpc') => {
    const result = await fetcher(project + '/rest/v1/rpc/' + endpoint, {
      method: 'POST', signal: AbortSignal.timeout(12000),
      headers: { ...credentials, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_action: action, p_token: token, p_data: data })
    });
    if (!result.ok) throw new Error('Service database request failed (' + action + ', HTTP ' + result.status + ')');
    return await result.json();
  };
  const storage = async (path, method, extra = {}) => {
    const { headers, ...options } = extra;
    return await fetcher(project + '/storage/v1/object/' + path, {
      method, signal: AbortSignal.timeout(25000), ...options, headers: { ...credentials, ...headers }
    });
  };
  const storagePath = path => path.split('/').map(encodeURIComponent).join('/');
  const removeStage = async (id, files) => {
    if (!files.length) return;
    const result = await storage(bucket, 'DELETE', {
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: files.map(f => f.path) })
    });
    if (result.ok) await rpc('unstage_files', { id });
  };
  const sessionToken = value => typeof value === 'string' && value.length <= 160 && value.length > 0 ? value : null;

  const alertState = (code) => ({
    auth: 401, credentials: 401, rate: 429, forbidden: 403, not_found: 404, stale: 409, duplicate_conflict: 409, busy: 409, closed: 503
  })[code] || 400;
  const verifyResult = response => {
    if (response.error) throw new ServiceError(response.error, '', alertState(response.error));
    return response;
  };
  async function rate(request, operation, max) {
    // Supabase's gateway sets x-real-ip. The global bucket also bounds work if that header is unavailable.
    const host = request.headers.get('x-real-ip') || 'unknown';
    const result = await rpc('rate', { key: operation + ':' + hash(host.slice(0, 100)), max });
    if (!result.allowed) throw new ServiceError('rate', '', 429);
  }

  async function submit(request) {
    await rate(request, 'submit', 25);
    const data = await bodyWithLimit(request, maxBytes + 65536);
    if (!(data instanceof FormData)) throw new ServiceError('invalid');
    let input;
    try { input = JSON.parse(data.get('payload')); } catch { throw new ServiceError('invalid'); }
    if (!input || !uuid(input.key)) throw new ServiceError('invalid');
    input.key = input.key.toLowerCase();
    const settings = await rpc('internal_settings');
    const config = notEmpty(settings.config, defaults);
    if (!config.accepting && data.getAll('file').length === 0) {
      // A retry can still read the confirmation of a request accepted before intake was paused.
      const prior = verifyResult(await rpc('lookup', { key: input.key, fingerprint: await fingerprint(input, []) }));
      if (prior.number) return prior;
      throw new ServiceError('closed', '', 503);
    }
    const files = await readFiles(data);
    const dataHash = await fingerprint(input, files);
    const keyData = { key: input.key, fingerprint: dataHash };
    const prior = verifyResult(await rpc('lookup', keyData));
    if (prior.number) return prior;
    if (!config.accepting) throw new ServiceError('closed', '', 503);
    const verified = validateSubmission(config, settings.brands, input, files);
    const stage = crypto.randomUUID();
    const stored = files.map(({ file: _file, ...meta }) => {
      const id = crypto.randomUUID();
      return { ...meta, id, path: stage + '/' + id };
    });
    if (stored.length) {
      await rpc('stage_files', { id: stage, files: stored });
      try {
        for (let i = 0; i < stored.length; i++) {
          const result = await storage(bucket + '/' + storagePath(stored[i].path), 'POST', {
            headers: { 'Content-Type': stored[i].type, 'x-upsert': 'false' }, body: files[i].file
          });
          if (!result.ok) throw new Error('Storage upload failed');
        }
      } catch {
        await removeStage(stage, stored).catch(() => {});
        throw new ServiceError('upload', 'files', 503);
      }
    }
    // If submission's outcome is unknown, the worker clears uncommitted uploads after the staging period.
    const result = await rpc('submit', { ...keyData, ...verified, country: input.country,
      type: input.type, channel: input.channel, revision: settings.revision, upload: stored.length ? stage : null });
    if (result.error || result.duplicate) await removeStage(stage, stored).catch(() => {});
    return verifyResult(result);
  }

  async function login(request, password) {
    const match = typeof password === 'string' && password.match(passwordPattern);
    if (!match) throw new ServiceError('credentials', '', 401);
    await rate(request, 'login', 10);
    const id = match[1];
    const budget = await rpc('rate', { key: 'account:' + id, max: 10 });
    if (!budget.allowed) throw new ServiceError('rate', '', 429);
    const { secret } = await rpc('login_challenge', { id });
    const [salt, expected] = (secret || ('0'.repeat(32) + ':' + '0'.repeat(128))).split(':');
    const derived = await deriveSecret(password, salt);
    if (!secret || !timingSafeEqual(Buffer.from(derived, 'hex'), Buffer.from(expected, 'hex'))) throw new ServiceError('credentials', '', 401);
    const token = 'svc-session-' + bytes(32);
    return { ...verifyResult(await rpc('login_finish', { id, secret, token })), token };
  }

  const masterRpc = (action, data, token) => rpc(action, data, token, 'laute_service_auth');
  async function matchesSecret(password, secret) {
    const [salt, expected] = secret.slice('scrypt$'.length).split(':');
    const actual = await deriveSecret(password, salt);
    return timingSafeEqual(Buffer.from(actual, 'hex'), Buffer.from(expected, 'hex'));
  }

  async function hashPassword(password) {
    const salt = bytes(16);
    return 'scrypt$' + salt + ':' + await deriveSecret(password, salt);
  }

  async function cmsLogin(request, password) {
    if (typeof password !== 'string' || password.length < 1 || password.length > 200) throw new ServiceError('credentials', '', 401);
    await rate(request, 'cms', 12);
    const challenge = verifyResult(await masterRpc('challenge'));
    if (challenge.secret && !challenge.locked && await matchesSecret(password, challenge.secret)) {
      return verifyResult(await masterRpc('accept', { verified: challenge.secret }));
    }
    const legacy = await masterRpc('legacy_login', { password, ip: request.headers.get('x-real-ip') || 'unknown' });
    if (legacy.success) {
      // Bcrypt used to ignore bytes past 72. Avoid choosing a new canonical
      // password for a legacy operator who signs in with a longer value.
      if (legacy.session?.role === 'admin' && !challenge.secret && Buffer.byteLength(password) <= 72) {
        const new_secret = await hashPassword(password);
        await masterRpc('upgrade', { new_secret, legacy_password: password }, legacy.token);
      }
      return legacy;
    }
    if (!challenge.secret) throw new ServiceError(challenge.locked ? 'rate' : 'credentials', '', challenge.locked ? 429 : 401);
    if (challenge.locked) throw new ServiceError('rate', '', 429);
    return verifyResult(await masterRpc('reject', { verified: challenge.secret }));
  }

  async function cmsChange(request, data, token) {
    if ((await rpc('session', {}, token)).session?.role !== 'admin') throw new ServiceError('auth', '', 401);
    await rate(request, 'change', 6);
    const previous = data.previous, next = data.next;
    if (typeof next !== 'string' || next.trim() !== next || next.length < 6 || next.length > 200 ||
      typeof previous !== 'string' || !previous || previous.length > 200) throw new ServiceError('password_format');
    const challenge = verifyResult(await masterRpc('challenge'));
    if (challenge.secret && !await matchesSecret(previous, challenge.secret)) throw new ServiceError('credentials', '', 401);
    const new_secret = await hashPassword(next);
    return verifyResult(await masterRpc('change', { new_secret, verified: challenge.secret,
      legacy_password: challenge.secret ? undefined : previous }, token));
  }

  const hasResend = () => Boolean(env('RESEND_API_KEY') && env('LAUTE_NOTIFICATION_FROM'));
  const siteMail = (action, data = {}) => rpc(action, data, null, 'laute_service_mail');
  const mailReady = async () => hasResend() || (await siteMail('available').catch(() => ({}))).ready === true;

  async function notifyService(job) {
    if (job.action === 'poll' ? !job.provider_id?.startsWith('site:') : hasResend()) {
      return processEmail(job, env, fetcher);
    }
    const result = await siteMail(job.action, {id:job.id, lease:job.lease});
    if (!result.id || ['failed','stopped'].includes(result.state) || result.state?.startsWith('rejected_')) {
      return {state:'failed',detail:'Проверьте журнал писем в разделе «Заявки»'};
    }
    if (job.action === 'send') {
      return {state:'accepted',provider_id:'site:'+result.id,detail:'В очереди сайта. Статус в разделе «Заявки»'};
    }
    // FormSubmit provides no delivery receipt. Never claim inbox delivery.
    return {state:'waiting',detail:'Нет подтверждения доставки. Проверьте журнал писем в разделе «Заявки»'};
  }

  async function runWorker(proof) {
    if (!/^[a-f0-9]{64}$/.test(proof || '') || !(await rpc('worker_auth', { proof })).allowed) throw new ServiceError('auth', '', 401);
    const { uploads } = await rpc('cleanup');
    for (const stage of uploads) await removeStage(stage.id, stage.files).catch(() => {});
    let processed = 0;
    for (; processed < 8; processed++) {
      const { job } = await rpc('claim');
      if (!job) break;
      const result = await notifyService(job);
      await rpc('complete', { ...result, id: job.id, lease: job.lease });
      // Resend's default project limit is shared by the existing notification worker.
      await new Promise(resolve => setTimeout(resolve, 600));
    }
    return { processed };
  }

  async function importSheet(url, token) {
    if ((await rpc('session', {}, token)).session?.role !== 'admin') throw new ServiceError('forbidden', '', 403);
    let parsed;
    try { parsed = new URL(url); } catch { throw new ServiceError('sheet'); }
    const match = parsed.pathname.match(/^\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,120})(?:\/.*)?$/);
    if (parsed.origin !== 'https://docs.google.com' || !match) throw new ServiceError('sheet');
    let endpoint = 'https://docs.google.com/spreadsheets/d/' + match[1] + '/export?format=xlsx';
    for (let i = 0; i < 4; i++) {
      const result = await fetcher(endpoint, { redirect: 'manual', signal: AbortSignal.timeout(12000) });
      if ([301, 302, 303, 307, 308].includes(result.status)) {
        const next = new URL(result.headers.get('location') ?? '', endpoint);
        if (next.protocol !== 'https:' || next.username || next.password || next.port ||
          !next.hostname.endsWith('.googleusercontent.com')) break;
        endpoint = next.href;
        continue;
      }
      if (!result.ok || !result.body || Number(result.headers.get('content-length')) > 10485760 ||
        !/(spreadsheetml|octet-stream)/i.test(result.headers.get('content-type') || '')) break;
      let total = 0;
      const bounded = result.body.pipeThrough(new TransformStream({ transform(chunk, controller) {
        total += chunk.byteLength;
        if (total > 10485760) controller.error(new Error('Spreadsheet too large'));
        else controller.enqueue(chunk);
      } }));
      return new Response(bounded, { headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Cache-Control': 'no-store' } });
    }
    throw new ServiceError('sheet');
  }

  async function authorized(action, data, token) {
    if (!token) throw new ServiceError('auth', '', 401);
    if (action === 'save_staff') {
      if ((await rpc('session', {}, token)).session?.role !== 'admin') throw new ServiceError('forbidden', '', 403);
      if (typeof data.name !== 'string' || !data.name.trim() || data.name.length > 120 || typeof data.active !== 'boolean' ||
        (data.id && !/^[a-f0-9]{16}$/.test(data.id))) throw new ServiceError('staff');
      const id = data.id || bytes(8);
      const password = !data.id || data.reset ? 'svc-' + id + '-' + bytes(16) : undefined;
      const salt = password && bytes(16);
      const secret = password && salt + ':' + await deriveSecret(password, salt);
      return { ...verifyResult(await rpc(action, { id, name: data.name.trim(), active: data.active, secret }, token)), password };
    }
    if (action === 'save_draft' || action === 'publish') {
      if ((await rpc('session', {}, token)).session?.role !== 'admin') throw new ServiceError('forbidden', '', 403);
      const reason = settingsError(data.config, action === 'publish');
      if (reason) throw new ServiceError('settings', reason);
      if (action === 'publish' && data.config.accepting && !(await mailReady()))
        throw new ServiceError('provider');
    }
    if (action === 'save_brand') {
      const name = typeof data.name === 'string' ? data.name.replace(/\s+/g, ' ').trim() : '';
      if (!name || name.length > 100 || (data.id && !uuid(data.id)) || typeof data.mixer_legacy !== 'boolean') throw new ServiceError('brand');
      return verifyResult(await rpc(action, { ...data, name }, token));
    }
    if (action === 'import_sheet') return importSheet(data.url, token);
    if (['detail', 'attachment', 'update_request', 'retry'].includes(action) && !uuid(data.id)) throw new ServiceError('not_found', '', 404);
    const result = verifyResult(await rpc(action, data, token));
    if (action === 'config') return {
      ...result, published: notEmpty(result.published, defaults),
      draft: notEmpty(result.draft, notEmpty(result.published, defaults)),
      providerConfigured: await mailReady()
    };
    if (action === 'attachment') {
      const file = result.file;
      const object = await storage('authenticated/' + bucket + '/' + storagePath(file.path), 'GET');
      if (!object.ok) throw new ServiceError('attachment', '', 404);
      return new Response(object.body, { headers: {
        'Content-Type': 'application/octet-stream', 'Content-Disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(file.name),
        'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store'
      } });
    }
    return result;
  }

  const allowedOrigins = new Set(['https://markpronenko7-cloud.github.io', 'https://laute.ltd', 'https://www.laute.ltd',
    'http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:4173', 'http://127.0.0.1:4173']);
  return async request => {
    const origin = request.headers.get('origin');
    const headers = {
      'Vary': 'Origin', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
      'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Cache-Control': 'no-store'
    };
    if (allowedOrigins.has(origin)) headers['Access-Control-Allow-Origin'] = origin;
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'POST') return Response.json({ error: 'method' }, { status: 405, headers });
    try {
      let result;
      const proof = request.headers.get('x-laute-service-worker');
      if (proof) result = await runWorker(proof);
      else if (request.headers.get('content-type')?.startsWith('multipart/form-data')) result = await submit(request);
      else {
        const body = await bodyWithLimit(request, 300000);
        if (!body || typeof body !== 'object') throw new ServiceError('invalid');
        const { action, data = {}, token } = body;
        if (action === 'config_public') {
          const settings = await rpc('internal_settings');
          result = publicSettings(notEmpty(settings.config, defaults), settings.brands);
        } else if (action === 'login') result = await login(request, data.password);
        else if (action === 'cms_login') result = await cmsLogin(request, data.password);
        else if (action === 'cms_change') result = await cmsChange(request, data, sessionToken(token));
        else if (authenticatedActions.has(action)) result = await authorized(action, data, sessionToken(token));
        else throw new ServiceError('invalid');
      }
      if (result instanceof Response) {
        for (const [k,v] of Object.entries(headers)) if (!result.headers.has(k)) result.headers.set(k,v);
        return result;
      }
      return Response.json(result, { headers });
    } catch (error) {
      if (error instanceof ServiceError) return Response.json({ error: error.code, field: error.field }, { status: error.status, headers });
      console.error(error instanceof Error && error.message.startsWith('Service database request failed') ? error.message : 'Service request failed');
      return Response.json({ error: 'unavailable' }, { status: 503, headers });
    }
  };
}
