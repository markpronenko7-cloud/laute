import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const root = path.resolve(process.env.PGLITE_MODULE_PATH || '.temp/qa/node_modules/@electric-sql/pglite');
const { PGlite } = await import(pathToFileURL(path.join(root,'dist/index.js')));
const db = new PGlite();
const rpc = async (action, data={}, token='qa') =>
  (await db.query('select public.laute_mail_admin($1,$2,$3) result',[token,action,JSON.stringify(data)])).rows[0].result;
try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema laute_mail; create schema laute_buy_private;
    create table laute_buy_private.recipients(id uuid,channel text,notification_address text);
    create table laute_buy_private.outbox(id uuid,request_id uuid,recipient_id uuid,state text);
    create table laute_buy_private.requests(id uuid,number text);
    create table laute_mail.config(proof text,ready boolean);
    insert into laute_mail.config values('test',true);
    create table laute_mail.jobs(id uuid default gen_random_uuid(),source text,number text,recipient text,state text,
      attempts int default 0,next_at timestamptz default now(),receipt text,created_at timestamptz default now(),unique(source,number,recipient));
    create table laute_mail.leads(number text default 'qa',data jsonb,recipient text,channel text,sender text,created_at timestamptz default now());
    create table laute_site_content(id text,data jsonb);
    insert into laute_site_content values('published','{"inquiryRouting":{"defaults":{"order":"main@example.com","partner":"main@example.com","service":"main@example.com"}}}');
    create function public.laute_check_session(t text) returns boolean language sql as $$select t='qa'$$;
  `);
  await db.exec(await fs.readFile('supabase/migrations/20261227121000_mail_destinations.sql','utf8'));
  await assert.rejects(rpc('read',{},'bad'));
  const {routes,revision} = await rpc('read');
  assert.equal(routes.main,'main@example.com');
  await assert.rejects(rpc('save',{revision,routes:{...routes,main:'wrong'}}));
  routes.main='new@example.com';
  routes.defaults.portal='orders@example.com';
  routes.regions.kz={partner:'local@example.com'};
  const saved=await rpc('save',{revision,routes});
  assert.equal(saved.revision,revision+1);
  await assert.rejects(rpc('save',{revision,routes}));
  await assert.rejects(rpc('test',{email:'unknown@example.com'}));
  const test = await rpc('test',{email:routes.main});
  assert.equal(test.jobs[0].recipient,routes.main);
  await assert.rejects(rpc('test',{email:routes.main}));
  await db.exec("update laute_mail.jobs set state='unconfirmed'");
  assert.equal((await rpc('retry',{id:test.jobs[0].id})).jobs[0].state,'queued');
  await assert.rejects(rpc('retry',{id:test.jobs[0].id}));
  const lead=(await db.query(`select laute_submit_lead('{"region":"kz","phone":"mock","recipient":"other@example.com"}') result`)).rows[0].result;
  assert.equal(lead.queued,true);
  assert.equal(lead.recipient,undefined);
  assert.equal((await db.query('select recipient from laute_mail.leads')).rows[0].recipient,'local@example.com');
  await db.exec(`with r as (insert into laute_buy_private.requests values(gen_random_uuid(),'LB-1') returning id),
    q as (insert into laute_buy_private.recipients values(gen_random_uuid(),'cms','') returning id)
    insert into laute_buy_private.outbox select gen_random_uuid(),r.id,q.id,'pending' from r,q;`);
  assert.equal((await db.query("select recipient from laute_mail.jobs where source='buy'")).rows[0].recipient,routes.main);
  assert.equal((await db.query("select laute_mail.destination('portal') dst")).rows[0].dst,'orders@example.com');
  console.log('Mail settings, permissions, routing, verification and retries passed in isolated PostgreSQL.');
} finally { await db.close(); }
