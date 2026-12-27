import { diagnostics, matchDiagnostic } from '../src/data/serviceDiagnostics.js';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import XLSX from 'xlsx';
import { createServiceHandler } from '../supabase/functions/laute-service/handler.js';
import { defaults, settingsError } from '../supabase/functions/laute-service/settings.js';
import { applyExcelImport, parseAndValidateExcelFile } from '../src/utils/excelManager.js';

const root = path.resolve(process.env.PGLITE_MODULE_PATH || '.temp/qa/node_modules/@electric-sql/pglite');
const { PGlite } = await import(pathToFileURL(path.join(root, 'dist/index.js')));
const { pgcrypto } = await import(pathToFileURL(path.join(root, 'dist/contrib/pgcrypto.js')));
const origin = 'https://test.invalid';
const workerProof = 'a'.repeat(64);
export const jpeg = new File([Uint8Array.of(255,216,255,1,2,3)], 'обзор.jpg', { type:'image/jpeg' });
export const movie = new File([Buffer.from('00000014667479706d703432000000006d703432','hex')], 'fault.mp4', { type:'video/mp4' });

export async function setup() {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(`
    create schema extensions; create extension pgcrypto with schema extensions;
    create role anon; create role authenticated; create role service_role;
    create schema storage;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit integer,allowed_mime_types text[]);
    create table storage.objects(bucket_id text); alter table storage.objects enable row level security;
    grant usage on schema storage to anon;
    grant select on storage.objects to anon;
    create policy existing_media_read on storage.objects for select to public using(true);
    create table public.laute_products(article text primary key, brand text, status text, category text, raw_data jsonb default '{}');
    create table public.laute_backups(id text,backup_type text,description text,data jsonb,session_id text);
    create table public.laute_admin_sessions(token text primary key,expires_at timestamptz,ip_address text);
    create table public.laute_admin_auth(id text primary key,password_hash text not null,locked_until timestamptz,failed_attempts int default 0,updated_at timestamptz default now());
    create table public.laute_audit_log(id text,action text,action_title text,summary text,details text,session_id text);
    insert into public.laute_admin_auth values('master',extensions.crypt('qa-master-password',extensions.gen_salt('bf',4)),null,0,now());
    insert into public.laute_admin_sessions values('qa-admin',now()+interval '1 hour',null);
    insert into laute_products(article,brand,status,category) values('SEED','Laute','АКТИВЕН','Кухонные смесители');
    create function public.laute_check_session(text) returns boolean language sql as $$select exists(select 1 from public.laute_admin_sessions where token=$1 and expires_at>now())$$;
    create function public.laute_change_password(text,text,text) returns jsonb language sql as $$select '{"success":false}'::jsonb$$;
    create function public.laute_save_product(text,jsonb) returns jsonb language sql as $$
      insert into laute_products(article,brand,status,category) values($2->>'article',$2->>'brand',$2->>'status',$2->>'category')
      on conflict(article) do update set brand=excluded.brand,status=excluded.status,category=excluded.category
      returning '{"success":true}'::jsonb $$;
  `);
  await db.exec(await fs.readFile('supabase/migrations/20261018_lock_admin_login.sql','utf8'));
  await db.exec("create function public.laute_buy_login(text) returns jsonb language sql as $$select public.laute_login($1,null)$$");
  // The existing import RPC shares laute_save_product with ordinary product edits.
  const importSql = (await fs.readFile('supabase/migrations/20261018_admin_persistence.sql','utf8')).split('-- Published content')[0];
  await db.exec(importSql + '\ncommit;');
  await db.exec('create table public.laute_custom_pages(id text primary key,pages jsonb,updated_at timestamptz)');
  await db.exec(await fs.readFile('supabase/migrations/20261218101457_page_photo_conflict_check.sql','utf8'));
  const savePages = (value,token='qa-admin') => db.query('select public.laute_save_custom_pages($1,$2)',[token,JSON.stringify(value)]);
  const previous = {id:'service',slug:'service',status:'ЧЕРНОВИК',published:{photos:{cabin:'keep.jpg'}}};
  const next = {...previous,published:{photos:{...previous.published.photos,cover:'new.jpg'}}};
  const sibling = {id:'home',photoDrafts:{slide:'other.jpg'}};
  const edit = {operation:'page_photo',previous,next};
  await savePages([sibling,previous]);
  await assert.rejects(savePages(edit,'expired'),/Сессия/);
  await savePages(edit);
  await assert.rejects(savePages(edit),/изменилась/);
  assert.deepEqual((await db.query('select pages from laute_custom_pages')).rows[0].pages,[sibling,next]);
  await db.exec(await fs.readFile('supabase/migrations/20261210145315_laute_service_center.sql','utf8'));
  await db.exec(await fs.readFile('supabase/migrations/20261210145344_laute_service_cms_scrypt.sql','utf8'));
  await db.query('insert into laute_service_private.worker_config values(true,$1)', [workerProof]);
  const objects = new Map(), mail = [], outcomes = new Map();
  let siteReady = false;
  const siteJobs=[];
  let provider = true, send = () => true, failUpload = false, googleWorkbook = null;
  let disconnected = false;
  const rpc = (action, data = {}, token = null, name = 'laute_service_rpc') => db.query(
    'select public.' + name + '($1,$2,$3) result', [action, token, JSON.stringify(data)]
  ).then(r => r.rows[0].result);
  const handler = createServiceHandler(key => ({
    SUPABASE_URL: origin, SUPABASE_SERVICE_ROLE_KEY: 'test-key',
    RESEND_API_KEY: provider ? 'mock' : undefined, LAUTE_NOTIFICATION_FROM: provider ? 'qa@example.invalid' : undefined
  })[key], async (url, opts = {}) => {
    const uri = new URL(url);
    if (uri.hostname === 'docs.google.com') return new Response(googleWorkbook, {
      status: googleWorkbook ? 200 : 403, headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }
    });
    if (uri.hostname === 'api.resend.com') {
      if (opts.method === 'GET') return Response.json({ last_event: outcomes.get(uri.pathname.split('/').at(-1)) || 'sent' });
      const body = JSON.parse(opts.body);
      const id = opts.headers['Idempotency-Key'];
      mail.push({ ...body, id, accepted: send(body) });
      return mail.at(-1).accepted ? Response.json({ id }) : Response.json({}, { status: 500 });
    }
    assert.equal(opts.headers.apikey, 'test-key');
    if (uri.pathname.includes('/rpc/')) {
      const { p_action, p_token, p_data } = JSON.parse(opts.body);
      if (uri.pathname.endsWith('/laute_service_mail')) {
        if (p_action==='available') return Response.json({ready:siteReady});
        assert.ok(siteReady && p_data.id && p_data.lease);
        assert.deepEqual(Object.keys(p_data).sort(),['id','lease']);
        siteJobs.push(p_action);
        return Response.json({id:p_data.id,state:'queued'});
      }
      const result = await rpc(p_action, p_data, p_token, uri.pathname.split('/').at(-1));
      if (p_action === 'submit' && disconnected) { disconnected = false; throw new Error('Connection lost after commit'); }
      return Response.json(result);
    }
    assert.match(uri.pathname, /^\/storage\/v1\/object\//);
    const object = uri.pathname.split('laute-service-private')[1].replace(/^\//, '');
    if (opts.method === 'DELETE') {
      for (const prefix of JSON.parse(opts.body).prefixes) objects.delete(prefix);
      return Response.json([]);
    }
    if (opts.method === 'POST') {
      if (failUpload) return Response.json({}, { status: 500 });
      objects.set(object, opts.body);
      return Response.json({});
    }
    return objects.has(object) ? new Response(objects.get(object)) : new Response(null, { status: 404 });
  });
  const call = (action, data = {}, token = null) => handler(new Request(origin, {
    method:'POST', headers:{ 'Content-Type':'application/json','x-real-ip': 'qa' },
    body:JSON.stringify({ action,data,token })
  }));
  const json = async (...args) => (await call(...args)).json();
  const submit = (data, files = []) => {
    const form = new FormData();
    form.set('payload', JSON.stringify(data));
    for (const [file,kind] of files) { form.append('file',file); form.append('kind',kind); }
    return handler(new Request(origin, { method:'POST',body:form,headers:{ 'x-real-ip':'qa-' + data.key } }));
  };
  const publish = async config => {
    const { revision } = await json('config', {}, 'qa-admin');
    return json('publish',{ config,revision },'qa-admin');
  };
  const config = structuredClone(defaults);
  config.accepting = true;
  config.fallback = 'fallback@example.invalid';
  for (const c of config.countries) {
    c.email = c.id.toLowerCase() + '@example.invalid';
    c.warranty = 'https://example.invalid/warranty/' + c.id.toLowerCase();
  }
  return { db, rpc, handler, call, json, submit, publish, config, mail, outcomes, objects,
    worker: () => handler(new Request(origin, { method:'POST',headers:{ 'x-laute-service-worker':workerProof },body:'{}' })),
    siteJobs, setSiteReady: value => { siteReady=value; },
    setProvider: value => { provider = value; }, setSend: method => { send = method; }, setWorkbook: value => { googleWorkbook = value; },
    failNextUpload: value => { failUpload = value; }, disconnectAfterCommit: () => { disconnected = true; } };
}

export const requestData = (country, type, lang = 'ru', override = {}) => ({
  key: crypto.randomUUID(), country, type, lang, channel: 'email', contact: 'visitor@example.invalid',
  fields: type === 'mixer' ? { name:'QA',store:'Online seller', date:'2025-01-11',brand:'other',otherBrand:'QA brand',model:'M-123',reason:'body',description:'QA issue' }
    : { model:'C-123',description:'Door seal' },
  ...override
});

function verifyDiagnostics() {
  for (const [product, cases] of Object.entries(diagnostics)) {
    for (const [symptom, item] of Object.entries(cases)) {
      for (const phrase of Object.values(item.label)) {
        assert.deepEqual(matchDiagnostic(phrase, product), { product, symptom }, phrase);
      }
      for (const key of ['label','cause','check','help']) {
        for (const lang of ['ru','kz','en']) assert.ok(item[key][lang]?.trim(), product + ' ' + key + ' ' + lang);
      }
    }
  }
  for (const [phrase, product, symptom] of [
    ['Из крана капает вода', 'mixer', 'drip'],
    ['Вода течёт из-под ручки смесителя', 'mixer', 'handle'],
    ['Шүмектен су тамады', 'mixer', 'drip'],
    ['Shower door sticks', 'cabin', 'slide'],
    ['После душа вода на полу у кабины', 'cabin', 'leak'],
    ['Слабый напор в душе', 'shower', 'flow'],
    ['My shower hose is leaking', 'shower', 'hose'],
    ['На кухне вода под мойкой', 'sink', 'leak'],
    ['Kitchen sink drains slowly', 'sink', 'drain'],
    ['Раковинада су кетпейді', 'sink', 'drain'],
    ['Течёт шланг гигиенического душа', 'bidet', 'hose'],
    ['Аэратор брызгает в стороны', 'aerator', 'spray']
  ]) assert.deepEqual(matchDiagnostic(phrase), { product, symptom }, phrase);
  for (const [picked, phrase, symptom] of [
    ['shower','слабый напор','flow'], ['shower','слабый напрор','flow'],
    ['shower','вода еле идет','flow'], ['mixer','капаит','drip'],
    ['cabin','заедает','slide'], ['cabin','есік жабылмайды','gap'],
    ['sink','вода совсем не уходит','drain'], ['sink','clogged','drain'],
    ['bidet','шланг течёт','hose'], ['aerator','брызжет в стороны','spray'],
    ['shower','low water presure','flow'], ['mixer','су қысымы төмен','flow']
  ]) assert.deepEqual(matchDiagnostic(phrase, picked), { product:picked, symptom }, phrase);
  assert.deepEqual(matchDiagnostic('Мойка засорилась','shower'), { notice:'conflict', suggested:'sink' });
  assert.equal(matchDiagnostic('  ', 'mixer').notice, 'empty');
  assert.equal(matchDiagnostic('неизвестно','mixer').notice, 'unknown');
  assert.equal(matchDiagnostic('треснуло стекло','mixer').notice, 'danger');
  assert.equal(matchDiagnostic('вода под мойкой и не уходит','sink').notice, 'clarify');
  for (const phrase of ['Течёт', 'Слабый напор', 'Течёт кран', 'Кран капает и слабый напор', 'Shower and faucet low flow']) {
    assert.equal(matchDiagnostic(phrase).notice, 'clarify', phrase);
  }
  for (const phrase of ['Смеситель поёт', 'Кран не капает', 'Душевой шланг слабый', 'Faucet not dripping', 'Космос']) {
    assert.equal(matchDiagnostic(phrase).notice, 'unknown', phrase);
  }
  for (const phrase of ['Кран бьёт током', 'Треснуло стекло кабины', 'Flood under sink']) {
    assert.equal(matchDiagnostic(phrase).notice, 'danger', phrase);
  }
}

async function verify() {
  verifyDiagnostics();
  const f = await setup();
  const { db, rpc, json, call, config, publish, mail, outcomes, objects, submit } = f;
  const files = [[jpeg,'product'],[movie,'issue']];
  const result = async (...args) => (await submit(...args)).json();
  const sql = async query => (await db.query(query)).rows;
  try {
    assert.equal((await json('config_public')).accepting, false);
    assert.deepEqual((await json('config_public')).brands.map(x => x.name), ['LAUTE','Oute','Rainsberg']);
    assert.equal((await result(requestData('RU','mixer'))).error, 'closed');
    const invalid = structuredClone(config);
    invalid.fallback = '';
    assert.equal((await publish(invalid)).field, 'fallback');
    invalid.fallback = config.fallback;
    invalid.countries[0].channels = [];
    assert.equal((await publish(invalid)).field, 'country:RU');
    invalid.countries[0].channels = config.countries[0].channels;
    invalid.countries[0].warranty = '';
    assert.equal((await publish(invalid)).field, 'warranty:RU');
    invalid.accepting = false;
    assert.equal(settingsError(invalid, true), '');
    f.setProvider(false);
    assert.equal((await publish(config)).error, 'provider');
    f.setProvider(true);
    assert.equal(settingsError(config, true), '');

    const ruStaff = await json('save_staff',{name:'Staff RU',active:true},'qa-admin');
    const cnStaff = await json('save_staff',{name:'Staff CN',active:true},'qa-admin');
    const ruSession = await json('login',{ password: ruStaff.password });
    const cnSession = await json('login',{ password: cnStaff.password });
    assert.equal(ruSession.session.role,'service_staff');
    assert.equal((await sql('select count(*)::int count from laute_service_private.staff where length(secret)=161'))[0].count,2);
    assert.equal((await json('login',{ password: ruStaff.password.replace(/[a-f0-9]$/, 'z') })).error, 'credentials');
    config.countries[0].staff_id = ruStaff.staff.id;
    config.countries[2].staff_id = cnStaff.staff.id;
    assert.equal((await publish(config)).revision, 1);
    const publicConfig = await json('config_public');
    assert.deepEqual(publicConfig.countries.map(c => c.channels), [
      ['whatsapp','wechat','max','email'],['whatsapp','email'],['whatsapp','wechat','email'],['whatsapp','botim','email'],['whatsapp','email']
    ]);
    assert.ok(!JSON.stringify(publicConfig).includes('@example.invalid'));
    assert.equal((await json('config',{},ruSession.token)).error,'forbidden');
    assert.equal((await sql("select has_function_privilege('anon','public.laute_service_rpc(text,text,jsonb)','execute') as granted"))[0].granted,false);
    await db.exec("insert into storage.objects values('laute-media'),('laute-service-private');set role anon");
    assert.deepEqual(await sql('select bucket_id from storage.objects'), [{ bucket_id:'laute-media' }]);
    await db.exec('reset role');

    let index = 0;
    for (const country of config.countries) {
      for (const type of ['mixer','cabin']) {
        const lang = ['ru','kz','en'][index++ % 3];
        const data = requestData(country.id, type, lang, { recipient: 'spoofed@example.invalid' });
        const ok = await result(data,type === 'mixer' ? files : [[jpeg,'part']]);
        assert.match(ok.number,/^LS-\d+$/);
        assert.equal(ok.confirmation.success[lang], config.forms[type].success[lang]);
        assert.equal(ok.confirmation.success[lang].includes('{hours}'), type === 'mixer');
      }
    }
    assert.equal((await sql('select count(*)::int n from laute_service_private.requests'))[0].n,10);
    assert.deepEqual((await sql("select distinct country,snapshot->>'recipient' address from laute_service_private.requests order by country"))
      .map(row => row.address),['ae','cn','kz','ru','us'].map(id => id + '@example.invalid'));
    await f.worker();
    await f.worker();
    assert.equal(mail.length,10);
    assert.ok(mail.every(message => message.text.includes('visitor@example.invalid') && message.text.includes('service_file=')));
    assert.ok(mail.some(message => message.subject === 'Китай — Сервис смесителя'));
    assert.ok(mail.some(message => message.subject === 'ОАЭ — Запчасть для кабины'));
    assert.equal((await sql("select count(*)::int n from laute_service_private.outbox where state='accepted'"))[0].n,10);
    for (const entry of mail) outcomes.set(entry.id,'delivered');
    for (const _ of [0,1]) {
      await db.exec("update laute_service_private.outbox set next_at=now() where state='accepted'");
      await f.worker();
    }

    const ruList = await json('list',{},ruSession.token);
    assert.equal(ruList.requests.length,2);
    assert.ok(ruList.requests.every(r => r.country === 'RU'));
    const mixer = ruList.requests.find(r => r.type === 'mixer');
    const card = (await json('detail',{ id:mixer.id },ruSession.token)).request;
    assert.equal(card.attempts.at(-1).state,'delivered');
    assert.equal(card.files[1].type,'video/mp4');
    const restricted = { id:mixer.id,file:card.files[0].id };
    assert.equal((await call('attachment',restricted)).status,401);
    assert.equal((await call('attachment',restricted,cnSession.token)).status,404);
    assert.equal((await call('detail',{ id:mixer.id },cnSession.token)).status,404);
    const download = await call('attachment',restricted,ruSession.token);
    assert.equal(download.status,200);
    assert.equal(download.headers.get('content-type'),'application/octet-stream');
    assert.deepEqual(Buffer.from(await download.arrayBuffer()),Buffer.from(await jpeg.arrayBuffer()));
    assert.equal((await json('update_request',{ id:mixer.id,status:'closed',updated_at:card.updated_at },ruSession.token)).error,'decision');
    assert.deepEqual(await json('update_request',{ id:mixer.id,status:'closed',decision:'part',updated_at:card.updated_at },ruSession.token),{});
    const cabin = ruList.requests.find(r => r.type === 'cabin');
    const cabinCard = (await json('detail',{ id:cabin.id },ruSession.token)).request;
    assert.deepEqual(await json('update_request',{ id:cabin.id,status:'closed',answer:'In stock, €10',updated_at:cabinCard.updated_at },ruSession.token),{});

    const newConfig = structuredClone(config);
    newConfig.hours = 42;
    newConfig.forms.mixer.files.mb = 1;
    newConfig.countries[0].email = 'new-ru@example.invalid';
    newConfig.countries[0].channels = newConfig.countries[0].channels.filter(id => id !== 'max');
    newConfig.countries[2].email = '';
    const draftResult = await json('save_draft', { config:newConfig,revision:1 },'qa-admin');
    assert.equal(draftResult.revision,2);
    assert.ok((await json('config_public')).countries[0].channels.includes('max'));
    assert.equal((await publish(newConfig)).revision,3);
    const fresh = await json('config_public');
    assert.equal(fresh.hours,42);
    assert.equal(fresh.forms.mixer.files.mb,1);
    assert.deepEqual(fresh.countries.slice(1).map(c => c.channels),publicConfig.countries.slice(1).map(c => c.channels));
    assert.equal((await result(requestData('RU','mixer','ru',{ channel:'max',contact:'+79995555555' }))).error,'channel');
    assert.equal((await result(requestData('CN','cabin','en',{ channel:'max',contact:'+79995555555' }))).error,'channel');
    const oversized = new File([new Uint8Array([255,216,255]),new Uint8Array(1048576)],'big.jpg',{type:'image/jpeg'});
    assert.equal((await result(requestData('RU','mixer'),[[oversized,'product']])).error,'files_size');
    assert.equal((await result(requestData('RU','mixer'),[[new File(['<html>'],'fake.jpg',{type:'image/jpeg'}),'product']])).error,'files_type');
    const wrong = requestData('CN','mixer','en',{ channel:'wechat',contact:'whitespace id' });
    assert.equal((await result(wrong)).error,'contact');
    const unknown = requestData('CN','mixer','en');
    unknown.fields.unknownModel = true;
    delete unknown.fields.model;
    assert.equal((await result(unknown,[[movie,'issue']])).error,'model_photo');
    const fallback = await result(unknown,[[jpeg,'product']]);
    assert.equal(fallback.confirmation.hours,42);
    const wechat = requestData('RU','mixer','kz',{ channel:'wechat',contact:'wechat_123' });
    const before = objects.size;
    f.failNextUpload(true);
    assert.equal((await result(wechat,files)).error,'upload');
    f.failNextUpload(false);
    f.disconnectAfterCommit();
    const initialError = await result(wechat,files);
    assert.equal(initialError.error,'unavailable');
    const repeated = await result({ ...wechat,lang:'en' },files);
    assert.ok(repeated.number && repeated.duplicate);
    assert.equal(objects.size,before+2);
    assert.equal((await result({ ...wechat,contact:'abc_123' },files)).error,'duplicate_conflict');
    assert.equal((await sql("select snapshot->>'recipient' recipient from laute_service_private.requests where snapshot->>'contact'='wechat_123'"))[0].recipient,'new-ru@example.invalid');
    assert.equal((await sql("select snapshot->>'recipient' recipient from laute_service_private.requests where seq=11"))[0].recipient,'fallback@example.invalid');
    assert.equal((await json('detail',{ id:mixer.id },'qa-admin')).request.snapshot.recipient,'ru@example.invalid');

    // Carrier bounce after acceptance, followed by a failed second send, then fallback.
    await f.worker();
    const initial = mail.find(m => m.to[0] === 'new-ru@example.invalid');
    outcomes.set(initial.id,'bounced');
    const target = await sql("select id from laute_service_private.requests where snapshot->>'contact'='wechat_123'");
    const updatePending = () => db.query("update laute_service_private.outbox set next_at=now() where request_id=$1 and state in ('pending','accepted')",[target[0].id]);
    await updatePending();
    await f.worker();
    f.setSend(m => m.to[0] !== 'new-ru@example.invalid');
    await updatePending();
    await f.worker();
    const afterFailure = (await json('detail',{ id:target[0].id },'qa-admin')).request;
    assert.equal(afterFailure.attempts.filter(a => a.state === 'failed').length,2);
    assert.ok(afterFailure.jobs.some(j => j.fallback && j.address === 'fallback@example.invalid'));
    await db.query("update laute_service_private.outbox set state='delivered' where request_id=$1 and fallback",[target[0].id]);
    assert.deepEqual(await json('retry',{ id:target[0].id },'qa-admin'),{});
    assert.equal((await json('detail',{ id:target[0].id },'qa-admin')).request.attempts.at(-1).state,'manual');
    assert.equal((await sql("select count(*)::int n from laute_service_private.requests where snapshot->>'contact'='wechat_123'"))[0].n,1);
    assert.ok((await json('history',{},'qa-admin')).history.some(row => row.action === 'publish' && row.current.hours === 42));

    // With no Resend credentials the private queue receives only the leased job reference.
    f.setProvider(false);
    f.setSiteReady(true);
    assert.equal((await json('config',{},'qa-admin')).providerConfigured,true);
    await f.worker();
    assert.ok(f.siteJobs.includes('send'));
    f.setProvider(true);

    // Manual save, Excel and an exported Google workbook share product persistence.
    const manual = (article,brand,status,category) => db.query('select public.laute_save_product($1,$2)',[
      'qa-admin',JSON.stringify({ article,brand,status,category })
    ]);
    await manual('MOCK-HIDDEN','Only Draft','СКРЫТ','Кухонные смесители');
    await manual('MOCK-CABIN','Only Cabin','АКТИВЕН','Душевые кабины');
    await manual('MOCK-MANUAL','Manual Mix','АКТИВЕН','Смесители для раковины');
    const workbook = (article,brand) => {
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([
        ['Артикул (SKU) *','Название товара *','Категория *','Цена *','Бренд'],
        [article,'QA faucet','Кухонные смесители',100,brand]
      ]),'Товары');
      return XLSX.write(wb,{type:'buffer',bookType:'xlsx'});
    };
    const importWorkbook = async buffer => {
      const parsed = await parseAndValidateExcelFile(buffer,[],{ publishByDefault:true });
      assert.equal(parsed.validRows.length,1);
      const products = applyExcelImport([],parsed.validRows);
      await db.query('select public.laute_import_products($1,$2,$3)',['qa-admin',JSON.stringify(products),'[]']);
    };
    await importWorkbook(workbook('MOCK-EXCEL','New   Import'));
    const imported = (await json('config_public')).brands.find(b => b.name === 'New Import');
    assert.ok(imported);
    f.setWorkbook(workbook('MOCK-SHEET','new import'));
    const exported = await call('import_sheet',{ url:'https://docs.google.com/spreadsheets/d/012345678901234567890123/edit' },'qa-admin');
    assert.equal(exported.status,200);
    await importWorkbook(new Uint8Array(await exported.arrayBuffer()));
    assert.equal((await json('config_public')).brands.filter(b => /new import/i.test(b.name)).length,1);
    const historical = requestData('KZ','mixer');
    historical.fields.brand = imported.id;
    const saved = await result(historical);
    assert.ok(saved.number);
    await json('save_brand',{ id:imported.id,name:'Renamed Brand',mixer_legacy:false },'qa-admin');
    await db.exec("update public.laute_products set status='СКРЫТ' where article in ('MOCK-EXCEL','MOCK-SHEET')");
    const names = (await json('config_public')).brands;
    assert.ok(names.some(b => b.id === imported.id && b.name === 'Renamed Brand'));
    assert.ok(names.some(b => b.name === 'Manual Mix'));
    assert.ok(names.every(b => !['Only Cabin','Only Draft'].includes(b.name)));
    const branded = (await json('list',{ brand:imported.id },'qa-admin')).requests;
    assert.equal(branded.find(r => r.number === saved.number).brand,'New Import');
    assert.equal((await sql("select count(*)::int n from laute_products where brand='Renamed Brand'"))[0].n,2);

    const migrated = await json('cms_login',{ password:'qa-master-password' });
    assert.equal(migrated.session.role,'admin');
    assert.equal((await sql("select password_hash like 'scrypt$%' migrated from laute_admin_auth"))[0].migrated,true);
    assert.equal((await json('cms_login',{ password:'qa-master-password' })).session.role,'admin');
    assert.equal((await json('cms_change',{ previous:'bad-password',next:'new-master-password' },migrated.token)).error,'credentials');
    assert.equal((await json('cms_change',{ previous:'qa-master-password',next:'new-master-password' },migrated.token)).success,true);
    assert.equal((await json('cms_login',{ password:'qa-master-password' })).error,'credentials');
    assert.equal((await json('cms_login',{ password:'new-master-password' })).session.role,'admin');
    for (let i=0;i<4;i++) assert.equal((await json('cms_login',{ password:'no' })).error,'credentials');
    assert.equal((await json('cms_login',{ password:'no' })).error,'rate');
    assert.equal((await json('cms_login',{ password:'new-master-password' })).error,'rate');
    console.log('Service acceptance passed: 5 countries × 2 forms, 3 languages, attachments, delivery/retry, isolation, catalog and scrypt.');
  } finally { await db.close(); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await verify();
