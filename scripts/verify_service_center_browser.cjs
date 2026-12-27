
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
    const country = name => center.locator('.service-step').getByRole('button',{name,exact:true});
    const options = async () => (await page.locator('#service-channel option').evaluateAll(nodes => nodes.slice(1).map(o => o.value)));
    const matrix = [
      ['РФ',['whatsapp','wechat','max','email']],
      ['Казахстан',['whatsapp','email']],
      ['Китай',['whatsapp','wechat','email']],
      ['ОАЭ',['whatsapp','botim','email']],
      ['США',['whatsapp','email']]
    ];
    await open();
    const cart = page.locator('.mobile-dock .dock-cart');
    await cart.tap();
    await page.locator('.laute-cart-close-btn').tap();
    await page.locator('.laute-cart-backdrop').waitFor({state:'detached'});
    await cart.waitFor({state:'visible'});
    assert.equal(await center.locator('h1').evaluate(node => getComputedStyle(node).color),'rgb(255, 255, 255)');
    assert.equal(await center.locator('.service-product:disabled').count(), 2);
    await center.locator('.service-product img').evaluateAll(images => Promise.all(images.map(image => image.decode())));
    await center.locator('.service-hero img').evaluate(image => image.decode());
    assert.equal(await form.count(),0);
    assert.deepEqual(await center.locator('.service-country-grid [aria-pressed=true]').count(),0);
    const guide = center.locator('.service-diagnostics');
    const toggle = guide.locator('summary');
    const groups = guide.getByRole('group');
    assert.equal(await guide.getAttribute('open'),'');
    await guide.locator('#guide-query').fill('Из крана капает вода');
    await guide.locator('#guide-query').press('Enter');
    await guide.locator('dl').waitFor();
    assert.match(await guide.locator('dd').first().textContent(),/излива/);
    const query = guide.locator('#guide-query');
    const find = guide.getByRole('button',{name:'Найти решение'});
    await query.fill('');
    await guide.getByRole('button',{name:'Душевая система'}).click();
    await query.pressSequentially('слабый напор');
    const picked = guide.locator('.guide-products [aria-pressed=true]');
    assert.equal(await picked.textContent(),'Душевая система');
    await find.click();
    assert.match(await guide.locator('dl').innerText(),/лейк/);
    await page.waitForFunction(() => {
      const answer = document.querySelector('.service-guide dl').getBoundingClientRect();
      const dock = document.querySelector('.mobile-dock').getBoundingClientRect();
      return answer.top >= 0 && answer.bottom <= Math.min(innerHeight, dock.top);
    });
    assert.equal(await picked.textContent(),'Душевая система');
    assert.equal(await query.inputValue(),'слабый напор');
    await query.fill('шланг течёт');
    await query.press('Enter');
    assert.equal(await query.evaluate(el => el === document.activeElement),true);
    assert.match(await guide.locator('dl').innerText(),/шланг/);
    for (const [text,kind] of [['', 'empty'], ['кран капает','conflict'], ['внезапный шум','unknown'], ['протечка','clarify']]) {
      await query.fill(text);
      await find.click();
      assert.equal(await guide.locator('.guide-notice').getAttribute('data-kind'),kind);
      assert.equal(await picked.textContent(),'Душевая система');
      assert.equal(await query.inputValue(), text);
      assert.equal(await guide.locator('dl').count(),0);
    }
    await query.fill('');
    await toggle.press('Enter');
    assert.equal(await guide.getAttribute('open'),null);
    await toggle.press('Enter');
    for (const product of ['Смеситель','Душевая кабина']) {
      await groups.first().getByRole('button',{name:product}).press('Space');
      assert.equal(await guide.locator('dl').count(),0);
      const symptoms = groups.nth(1).getByRole('button');
      assert.equal(await symptoms.count(),3);
      for (const button of await symptoms.all()) {
        await button.press('Enter');
        const text = await guide.locator('dd').allTextContents();
        assert.equal(text.length,3);
        assert.ok(text.every(value => value.trim()));
      }
    }
    assert.equal(await center.locator('.service-product:disabled').count(),2);
    assert.equal(await form.count(),0);
    await toggle.press('Space');
    for (const [name,channels] of matrix) {
      await country(name).click();
      await country('Смеситель').click();
      await form.waitFor();
      assert.deepEqual(await options(),channels);
      assert.match(await center.getByRole('link',{name:'Условия гарантии на смесители'}).getAttribute('href'), /example\.invalid\/warranty\/[a-z]{2}$/);
      await country('Душевая кабина').click();
      if (name === 'РФ') {
        assert.equal(await form.count(),0);
        await center.getByRole('button',{name:'Нужна запчасть? Уточнить наличие и цену'}).click();
      }
      assert.deepEqual(await options(),channels);
      assert.doesNotMatch(await center.locator('.service-panel').innerText(),/36 час/);
      assert.equal(await form.locator('#service-brand').count(),0);
      assert.equal(await form.locator('#service-model').getAttribute('required'),null);
    }

    await country('РФ').click();
    await country('Смеситель').click();
    await page.locator('#service-channel').selectOption('max');
    await page.locator('#service-contact').fill('+79995555555');
    await page.locator('#service-description').fill('Из телефона. Течёт корпус.');
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.locator('.service-upload').click()
    ]);
    await chooser.setFiles(['public/images/brass_eccentric_macro.jpg','public/media/digital-mixer-demo.mp4']);
    await toggle.click();
    await groups.first().getByRole('button',{name:'Душевая кабина'}).click();
    await guide.getByRole('button',{name:'Вода на полу'}).click();
    assert.equal(await page.locator('#service-contact').inputValue(),'+79995555555');
    assert.equal(await page.locator('#service-description').inputValue(),'Из телефона. Течёт корпус.');
    await toggle.click();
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
      await page.evaluate(() => window.scrollTo({ top: 0, behavior:'instant' }));
      await page.locator('button[aria-controls="mobile-navigation"]:visible').click();
      await page.locator('#mobile-navigation .lang-buttons').getByRole('button',{ name,exact:true }).click();
    }
    await switchLang('КАЗ');
    assert.match(await guide.locator('dd').first().textContent(),/Су есіктер/);
    assert.equal(await country('Қытай').getAttribute('aria-pressed'),'true');
    assert.equal(await center.locator('.service-files li').count(),2);
    await form.getByRole('button',{ name:'Өтініш жіберу' }).click();
    assert.match(await center.getByRole('alert').innerText(),/Қолжетімді жауап арнасын/);
    await switchLang('ENG');
    assert.match(await guide.locator('dd').first().textContent(),/Water may escape/);
    assert.equal(await country('China').getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('#service-description').inputValue(),'Из телефона. Течёт корпус.');
    await fs.mkdir('.temp/service-center-qa',{ recursive:true });
    await page.evaluate(() => window.scrollTo(0,0));
    await page.screenshot({path:'.temp/service-center-qa/mixer-mobile.png',fullPage:true,animations:'disabled'});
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
    await switchLang('ENG');
    assert.match(await center.locator('.service-success').innerText(),/Request received.*36 hours.*WeChat/s);
    await switchLang('КАЗ');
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
    await page.evaluate(() => window.scrollTo(0,0));
    await page.screenshot({path:'.temp/service-center-qa/mobile.png', fullPage:true, animations:'disabled'});

    const desktop = await browser.newPage({ viewport:{ width:1440,height:1000 } });
    await intercept(desktop);
    await desktop.goto(base + 'service',{waitUntil:'domcontentloaded'});
    const wide = desktop.locator('.service-center');
    await wide.waitFor();
    await desktop.setViewportSize({width:1440,height:2200});
    const footerGap = () => desktop.locator('footer.footer').evaluate(footer =>
      document.documentElement.scrollHeight - (footer.getBoundingClientRect().bottom + scrollY));
    assert.ok(Math.abs(await footerGap()) <= 1, 'Footer reaches the bottom on tall screens');
    await wide.getByRole('button',{name:'РФ',exact:true}).click();
    assert.ok(Math.abs(await footerGap()) <= 1, 'No gap after selecting a country');
    await desktop.setViewportSize({width:1440,height:1000});
    await wide.locator('.service-step').getByRole('button',{name:'Смеситель',exact:true}).click();
    await desktop.locator('#service-channel').selectOption('email');
    await desktop.locator('#service-contact').fill('qa-wide@example.invalid');
    await wide.getByRole('button',{name:'Казахстан',exact:true}).click();
    assert.equal(await desktop.locator('#service-channel').inputValue(),'email');
    assert.equal(await desktop.locator('#service-contact').inputValue(),'qa-wide@example.invalid');
    await desktop.evaluate(() => window.scrollTo(0,0));
    await desktop.screenshot({path:'.temp/service-center-qa/mixer-wide.png',fullPage:true,animations:'disabled'});
    await wide.locator('.service-step').getByRole('button',{name:'Душевая кабина',exact:true}).click();
    assert.equal(await wide.locator('form').count(),0);
    await wide.getByRole('button',{name:'Нужна запчасть? Уточнить наличие и цену'}).click();
    await wide.locator('form').waitFor();
    await desktop.evaluate(() => window.scrollTo(0,0));
    await desktop.screenshot({path:'.temp/service-center-qa/cabin-wide.png',fullPage:true,animations:'disabled'});

    await desktop.route(endpoint, route => {
      const body=route.request().postData();
      if(body?.includes('"cms_login"')) return route.fulfill({json:{success:true,token:'qa-admin',session:{role:'admin'}}});
      return route.continue();
    });
    await desktop.route('**/rest/v1/rpc/laute_buy', route => {
      const { p_action } = route.request().postDataJSON();
      if (p_action === 'directory') return route.fulfill({ json:{ territories:[] } });
      if (p_action !== 'session') return route.fulfill({ status:400, json:{ error:'test_route' } });
      return route.fulfill({ json:{ valid:true,success:true,session:{ id:'qa',role:'admin',title:'Администратор LAUTE' } } });
    });
    await desktop.goto(base + 'admin?service_request=' + saved.id,{waitUntil:'domcontentloaded'});
    await desktop.locator('input[type=password]').first().fill('isolated');
    await desktop.getByRole('button',{name:'Войти',exact:true}).click();
    await desktop.getByRole('heading',{ name:new RegExp(saved.number) }).waitFor();
    assert.match(await desktop.locator('.service-admin-detail').innerText(),/wechat_123/);
    await desktop.getByRole('button',{ name:'Приём и страны',exact:true }).click();
    const accepting = desktop.getByLabel('Принимать онлайн-заявки');
    await accepting.uncheck();
    await desktop.getByRole('button',{ name:'Статус приёма' }).click();
    assert.match(await desktop.locator('.service-intake-status').innerText(), /открыт/);
    assert.match(await desktop.locator('.service-intake').innerText(), /В черновике приём выключен/);
    assert.equal((await f.json('config_public')).accepting, true);
    await desktop.getByRole('button',{ name:'Настроить приём и маршруты' }).click();
    await accepting.check();
    await desktop.getByRole('button',{ name:'Предпросмотр публикации' }).click();
    assert.match(await desktop.getByRole('heading',{name:'Маршруты после публикации'}).locator('..').innerText(),/ru@example.invalid/);
    await desktop.getByRole('button',{ name:'Формы',exact:true }).click();
    await desktop.getByRole('button',{ name:'Добавить вариант',exact:true }).first().click();
    const newReason = desktop.locator('label').filter({ hasText:/^o-[a-f0-9-]{36}$/ }).locator('input');
    await newReason.fill('Тестовая причина');
    for (const [locale, title] of [['kz','Тест себебі'],['en','Test reason']]) {
      await desktop.getByLabel('Язык редактирования').selectOption(locale);
      await newReason.fill(title);
    }
    await desktop.getByLabel('Часы до первого ответа в рабочие дни').fill('48');
    await desktop.getByLabel('Максимум МБ на файл').fill('1');
    await desktop.getByRole('button',{ name:'Сохранить черновик' }).click();
    await desktop.getByText('Черновик сохранён.').waitFor();
    assert.equal((await f.json('config_public')).hours,36);
    await desktop.getByRole('button',{ name:'Предпросмотр публикации' }).click();
    await desktop.getByRole('button',{ name:'Опубликовать настройки' }).click();
    await desktop.getByText('Настройки опубликованы.').waitFor();
    assert.equal((await f.json('config_public')).hours,48);
    assert.equal((await f.json('config_public')).forms.mixer.reasons.at(-1).label.en,'Test reason');

    await desktop.setViewportSize({width:320,height:740});
    await desktop.goto(base + 'service',{waitUntil:'domcontentloaded'});
    await wide.getByRole('button',{name:'РФ',exact:true}).click();
    await wide.locator('.service-step').getByRole('button',{name:'Смеситель',exact:true}).click();
    await wide.getByText(/48 часов/).waitFor();
    assert.match(await wide.locator('.service-panel > p').innerText(),/48 часов/);
    assert.match(await wide.locator('#service-file-limits').innerText(),/по 1 МБ/);
    assert.ok(await desktop.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await desktop.locator('#service-files').setInputFiles({name:'too-big.jpg',mimeType:'image/jpeg',buffer:Buffer.alloc(1048577)});
    await wide.getByText('Размер файла или общий объём превышает лимит.').waitFor();
    assert.equal(await wide.locator('.service-files li').count(),0);
    await desktop.locator('#service-channel').selectOption('email');
    await desktop.locator('#service-contact').fill('qa-wide@example.invalid');
    await desktop.locator('#service-name').fill('QA browser');
    await desktop.locator('#service-store').fill('Online seller');
    await desktop.locator('#service-date').fill('2025-01-11');
    await desktop.locator('#service-brand').selectOption({label:'LAUTE'});
    await desktop.locator('#service-model').fill('SKU-123');
    await desktop.locator('#service-reason').selectOption({label:'Тестовая причина'});
    await desktop.locator('#service-description').fill('Новое обращение для проверки срока.');
    await wide.getByRole('button',{name:'Отправить обращение'}).click();
    await wide.locator('.service-success').waitFor();
    assert.match(await wide.locator('.service-success').innerText(),/48 часов/);
    assert.deepEqual(errors,[]);
    console.log('Browser acceptance passed: mobile five-country matrix, three languages, actual JPEG and MP4, retry, CMS draft and publication.');
  } finally { await browser.close(); await new Promise(resolve => relay.close(resolve)); await f.db.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
