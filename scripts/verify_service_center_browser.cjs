
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const { Readable } = require('node:stream');
const { chromium, devices } = require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright');
const base = process.argv[2] || 'http://127.0.0.1:5173/laute/';

(async () => {
  const { setup } = await import('./verify_service_center.js');
  const f = await setup();
  const browser = await chromium.launch({ channel:'chrome' });
  const relay = http.createServer(async (incoming, outgoing) => {
    const request = new Request('http://127.0.0.1' + incoming.url, {
      method: incoming.method, headers: { ...incoming.headers, 'x-real-ip': 'qa-browser' },
      body: incoming.method === 'POST' ? Readable.toWeb(incoming) : undefined, duplex:'half'
    });
    const response = await f.handler(request);
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body) Readable.fromWeb(response.body).pipe(outgoing);
    else outgoing.end();
  });
  await new Promise(resolve => relay.listen(0, '127.0.0.1', resolve));
  const endpoint = 'http://127.0.0.1:' + relay.address().port + '/laute-service';
  const errors = [];
  try {
    assert.equal((await f.publish(f.config)).revision,1);
    const phone = await browser.newContext({ ...devices['Pixel 7'] });
    const page = await phone.newPage();
    const intercept = async target => {
      target.on('pageerror', e => errors.push(e.message));
      await target.addInitScript(url => {
        const fetch = window.fetch.bind(window);
        window.fetch = (input, options) => fetch(typeof input === 'string' && input.endsWith('/functions/v1/laute-service') ? url : input, options);
      }, endpoint);
    };
    await intercept(page);
    const open = async () => {
      await page.goto(base + 'service', { waitUntil:'domcontentloaded' });
      await page.locator('.service-hero h1').waitFor();
    };
    const center = page.locator('.service-center');
    const form = center.locator('form');
    const country = name => center.getByRole('button',{name,exact:true});
    const options = async () => (await page.locator('#service-channel option').evaluateAll(nodes => nodes.slice(1).map(o => o.value)));
    const matrix = [
      ['РФ',['whatsapp','wechat','max','email']],
      ['Казахстан',['whatsapp','email']],
      ['Китай',['whatsapp','wechat','email']],
      ['ОАЭ',['whatsapp','botim','email']],
      ['США',['whatsapp','email']]
    ];
    await open();
    assert.equal(await center.locator('h1').evaluate(node => getComputedStyle(node).color),'rgb(242, 247, 250)');
    assert.equal(await form.count(),0);
    assert.deepEqual(await center.locator('.service-country-grid [aria-pressed=true]').count(),0);
    for (const [name,channels] of matrix) {
      await country(name).click();
      await country('Смеситель').click();
      await form.waitFor();
      assert.deepEqual(await options(),channels);
      await country('Душевая кабина').click();
      if (name === 'РФ') {
        assert.equal(await form.count(),0);
        await center.getByRole('button',{name:'Нужна запчасть? Уточнить наличие и цену'}).click();
      }
      assert.deepEqual(await options(),channels);
      assert.doesNotMatch(await center.locator('.service-panel').innerText(),/36 час/);
      assert.equal(await form.locator('#service-brand').count(),0);
    }

    await country('РФ').click();
    await country('Смеситель').click();
    await page.locator('#service-channel').selectOption('max');
    await page.locator('#service-contact').fill('+79995555555');
    await page.locator('#service-description').fill('Из телефона. Течёт корпус.');
    await page.locator('#service-files').setInputFiles(['public/images/brass_eccentric_macro.jpg','public/media/digital-mixer-demo.mp4']);
    assert.equal(await center.locator('.service-files li').count(),2);
    await country('Китай').click();
    assert.deepEqual(await options(),['whatsapp','wechat','email']);
    assert.equal(await page.locator('#service-contact').count(),0);
    assert.equal(await page.locator('#service-description').inputValue(),'Из телефона. Течёт корпус.');
    assert.equal(await center.locator('.service-files li').count(),2);
    await center.getByRole('button',{ name:'Удалить digital-mixer-demo.mp4' }).click();
    assert.equal(await center.locator('.service-files li').count(),1);
    await page.locator('#service-files').setInputFiles('public/media/digital-mixer-demo.mp4');

    async function switchLang(name) {
      await page.locator('button[aria-controls="mobile-navigation"]:visible').click();
      await page.locator('#mobile-navigation .lang-buttons').getByRole('button',{ name,exact:true }).click();
    }
    await switchLang('КАЗ');
    assert.equal(await country('Қытай').getAttribute('aria-pressed'),'true');
    assert.equal(await center.locator('.service-files li').count(),2);
    await form.getByRole('button',{ name:'Өтініш жіберу' }).click();
    assert.match(await center.getByRole('alert').innerText(),/Қолжетімді жауап арнасын/);
    await switchLang('ENG');
    assert.equal(await country('China').getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('#service-description').inputValue(),'Из телефона. Течёт корпус.');
    await page.locator('#service-channel').selectOption('wechat');
    await page.locator('#service-contact').fill('wrong');
    await form.getByRole('button',{ name:'Submit service request' }).click();
    await center.getByText('Check the contact details for the selected method.').waitFor();

    await page.locator('#service-contact').fill('wechat_123');
    await page.locator('#service-name').fill('QA browser');
    await page.locator('#service-store').fill('Online seller');
    await page.locator('#service-date').fill('2025-01-11');
    await page.locator('#service-brand').selectOption('other');
    await page.locator('#service-model').fill('SKU-123');
    await page.locator('#service-reason').selectOption('body');
    f.disconnectAfterCommit();
    await form.getByRole('button',{ name:'Submit service request' }).click();
    await center.getByText('The request could not be sent. Your details are still in the form. Please try again.').waitFor();
    assert.equal(await center.locator('.service-success').count(),0);
    assert.equal(await center.locator('.service-files li').count(),2);
    await switchLang('РУС');
    await form.getByRole('button',{ name:'Отправить обращение' }).click();
    await center.locator('.service-success').waitFor();
    assert.match(await center.locator('.service-success').innerText(),/36 часов.*WeChat/s);
    assert.equal((await f.db.query('select count(*)::int n from laute_service_private.requests')).rows[0].n,1);
    const saved = (await f.json('list',{},'qa-admin')).requests[0];
    const details = (await f.json('detail',{ id:saved.id },'qa-admin')).request;
    assert.equal(details.files.length,2);
    assert.equal(details.snapshot.contact,'wechat_123');

    await switchLang('КАЗ');
    assert.match(await center.locator('.service-success').innerText(),/Өтініш қабылданды/);
    await country('Душ кабинасы').click();
    await page.locator('#service-channel').selectOption('email');
    await page.locator('#service-contact').fill('qa@example.invalid');
    await page.locator('#service-description').fill('Есік бөлшегі');
    await page.locator('#service-files').setInputFiles('public/images/brass_eccentric_macro.jpg');
    await form.getByRole('button',{ name:'Бағасы мен бар-жоғын сұрау' }).click();
    await center.locator('.service-success').waitFor();
    assert.match(await center.locator('.service-success').innerText(),/Сұрау қабылданды/);
    assert.doesNotMatch(await center.locator('.service-success').innerText(),/36/);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2));
    await fs.mkdir('.temp/service-center-qa',{ recursive:true });
    await page.evaluate(() => window.scrollTo(0,0));
    await page.screenshot({path:'.temp/service-center-qa/mobile.png', fullPage:true, animations:'disabled'});

    const desktop = await browser.newPage({ viewport:{ width:1440,height:1000 } });
    await intercept(desktop);
    await desktop.addInitScript(() => localStorage.setItem('laute_admin_token','qa-admin'));
    await desktop.route('**/rest/v1/rpc/laute_buy', route => route.fulfill({
      json:{ valid:true,success:true,session:{ id:'qa',role:'admin',title:'Администратор LAUTE' } }
    }));
    await desktop.goto(base + 'admin?service_request=' + saved.id,{waitUntil:'domcontentloaded'});
    await desktop.getByRole('heading',{ name:new RegExp(saved.number) }).waitFor();
    assert.match(await desktop.locator('.service-admin-detail').innerText(),/wechat_123/);
    await desktop.getByRole('button',{ name:'Страны',exact:true }).click();
    await desktop.getByRole('button',{ name:'Предпросмотр публикации' }).click();
    assert.match(await desktop.getByRole('heading',{name:'Маршруты после публикации'}).locator('..').innerText(),/ru@example.invalid/);
    await desktop.getByRole('button',{ name:'Формы',exact:true }).click();
    await desktop.getByLabel('Часы до первого ответа в рабочие дни').fill('48');
    await desktop.getByRole('button',{ name:'Сохранить черновик' }).click();
    await desktop.getByText('Черновик сохранён.').waitFor();
    assert.equal((await f.json('config_public')).hours,36);
    await desktop.getByRole('button',{ name:'Предпросмотр публикации' }).click();
    await desktop.getByRole('button',{ name:'Опубликовать настройки' }).click();
    await desktop.getByText('Настройки опубликованы.').waitFor();
    assert.equal((await f.json('config_public')).hours,48);
    assert.deepEqual(errors,[]);
    console.log('Browser acceptance passed: mobile five-country matrix, three languages, actual JPEG and MP4, retry, CMS draft and publication.');
  } finally { await browser.close(); await new Promise(resolve => relay.close(resolve)); await f.db.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
