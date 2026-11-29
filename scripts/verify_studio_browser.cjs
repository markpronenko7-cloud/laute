// CMS visual regression checks. Every RPC write is confined to a disposable DB.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright');
const base = process.argv[2] || 'http://127.0.0.1:5174/laute/';
const output = process.env.STUDIO_QA_OUTPUT || '.temp/studio-qa';
fs.mkdirSync(output, { recursive: true });

(async () => {
  const { createBuyTestDatabase, buyFixtures, buyRpc } = await import('./verify_where_to_buy.js');
  const db = await createBuyTestDatabase();
  await buyFixtures(db);
  const content = JSON.parse(fs.readFileSync('public/data/content.json', 'utf8'));
  const browser = await chromium.launch({ channel: 'chrome' });
  const findings = [], errors = [];
  let checks = 0;
  const assertLayout = async (page, label) => {
    const issues = await page.evaluate(() => {
      const issues = [];
      if (document.documentElement.scrollWidth > innerWidth + 1) issues.push('document scrolls horizontally');
      for (const el of document.querySelectorAll('.admin-layout *, .visual-builder-root *')) {
        if (el.closest('[aria-hidden=true]') || ['STYLE','SCRIPT','OPTION'].includes(el.tagName)) continue;
        const r = el.getBoundingClientRect(), style = getComputedStyle(el);
        if (!r.width || !r.height || style.visibility === 'hidden' || el.closest('details:not([open])') && !el.closest('summary')) continue;
        if (r.right <= innerWidth + 2 && r.left >= -2) continue;
        let localScroll = false;
        for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
          if (/auto|scroll/.test(getComputedStyle(p).overflowX)
            && !p.matches('.admin-main-viewport, .admin-container, .admin-layout')) { localScroll = true; break; }
        }
        if (!localScroll) issues.push(`${el.tagName}.${String(el.className).slice(0,80)}: ${Math.round(r.left)}..${Math.round(r.right)}`);
      }
      const main = document.querySelector('.admin-main-viewport');
      if (main && main.scrollWidth > main.clientWidth + 1) issues.push('main content scrolls horizontally');
      return [...new Set(issues)].slice(0, 15);
    });
    if (issues.length) findings.push({ label, issues });
    if (process.env.AXE_SCRIPT_PATH && label.startsWith('1440')) {
      const audit = await page.evaluate(() => axe.run(document.querySelector('.admin-layout'), { runOnly: ['color-contrast'] }));
      const contrast = audit.violations.flatMap(v => v.nodes.map(n => ({ target: n.target, data: n.any[0]?.data })));
      if (contrast.length) findings.push({label, contrast});
    }
    checks++;
  };
  try {
    for (const width of (process.env.STUDIO_QA_WIDTHS?.split(',').map(Number) || [1440, 768, 390, 320])) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
      page.on('pageerror', e => errors.push({ width, error: e.message }));
      await page.addInitScript(() => {
        localStorage.setItem('laute_admin_token', 'qa-admin');
        localStorage.setItem('laute_lang', 'ru');
      });
      // The app can read published content/products, but no real administrative RPC is forwarded.
      await page.route('**/rest/v1/rpc/**', async route => {
        const fn = route.request().url().split('/').pop();
        const p = route.request().postDataJSON();
        try {
          let result;
          if (fn === 'laute_buy') {
            result = p.p_action === 'session'
              ? { valid: true, session: { role: 'admin', expiresAt: new Date(Date.now()+3600000).toISOString() } }
              : await buyRpc(db, p.p_action, p.p_data, p.p_token);
          } else if (fn === 'laute_get_admin_data') result = { draft: content, backups: [], logs: [] };
          else if (fn === 'laute_portal') result = { success: true, accounts: [], orders: [], products: [] };
          else if (fn === 'laute_get_orders') result = { success: true, orders: [] };
          else throw new Error('Unmocked administrative RPC: ' + fn);
          await route.fulfill({ json: result });
        } catch (e) { await route.fulfill({ status: 400, json: { message: e.message } }); }
      });
      await page.goto(base + 'admin');
      await page.locator('.admin-navbar').waitFor();
      if (process.env.AXE_SCRIPT_PATH) await page.addScriptTag({path: process.env.AXE_SCRIPT_PATH});
      const hasDock = await page.locator('.studio-dock').count();
      if (hasDock) await page.getByRole('button', {name:'Все разделы',exact:true}).click();
      const nav = hasDock ? await page.locator('.studio-dock-link').evaluateAll(els=>els.map(el=>el.dataset.sectionLabel))
        : await page.locator('.admin-nav-item').allTextContents();
      const labels = nav.map(s => s.replace(/\s*\d+\s*$/, '').trim());
      if (hasDock) {
        await assertLayout(page, width + ' all-section dock menu');
        await page.getByRole('button', {name:'Закрыть меню разделов',exact:true}).click();
        const dock = page.locator('.studio-dock');
        assert(await dock.evaluate(el => getComputedStyle(el).backdropFilter.includes('blur')), 'Dock uses actual backdrop blur');
        assert(await dock.evaluate(el => getComputedStyle(el).backgroundColor.startsWith('rgba')), 'Dock is translucent');
        const workspaceRect = await page.locator('.admin-main-viewport').boundingBox();
        const dockRect = await dock.boundingBox();
        assert(workspaceRect.y + workspaceRect.height <= dockRect.y, 'Dock has a separate band below editable content');
        assert(await page.locator('.studio-dock-water i').first().evaluate(el => getComputedStyle(el).animationName === 'none'), 'Reduced motion stops dock water');
        await page.emulateMedia({reducedMotion:'no-preference'});
        const water = page.locator('.studio-dock-water i').first();
        const start = await water.evaluate(el=>getComputedStyle(el).transform);
        await page.waitForTimeout(350);
        assert(await water.evaluate((el,start)=>getComputedStyle(el).transform !== start,start), 'Water animation progresses');
        await page.emulateMedia({reducedMotion:'reduce'});
        checks += 3;
        checks += 2;
      }
      const navigate = async label => {
        if (hasDock) {
          const direct = page.locator('.studio-dock-primary').getByRole('button',{name:label,exact:true});
          if (await direct.count() && await direct.isVisible()) await direct.click();
          else {
            await page.getByRole('button',{name:'Все разделы',exact:true}).click();
            await page.locator('.studio-dock-link').filter({has:page.locator('span').getByText(label,{exact:true})}).click();
          }
        } else if (width <= 768 && !['Обзор','Страницы','Товары'].includes(label)) {
          const menu = page.locator('.studio-mobile-navigation');
          await menu.locator('summary').click();
          await menu.getByRole('button', { name: label, exact: true }).click();
        } else {
          const button = page.locator('.admin-nav-item').filter({ hasText: label }).first();
          await button.evaluate(el => { if (el.closest('details')) el.closest('details').open = true; });
          await button.click();
        }
        await page.waitForTimeout(180);
        await assertLayout(page, width + ' ' + label);
      };
      for (const label of labels) {
        await navigate(label);
        if ([1440,390].includes(width)) await page.screenshot({ path: `${output}/${width}-${labels.indexOf(label)}.png` });
        if (['Страницы','Товары','Где купить','Обзор'].includes(label)) await page.screenshot({path:`${output}/${width}-${{'Страницы':'pages','Товары':'catalog','Где купить':'locations','Обзор':'dashboard'}[label]}.png`});
        if (label === 'Где купить') {
          await page.locator('.buy-admin-record').first().waitFor();
          await page.locator('.buy-admin-record').first().click();
          await page.getByLabel('Название на сайте', {exact:true}).fill('QA — ОченьДлинноеНазваниеТочкиБезПробелов'.repeat(4));
          await page.locator('.buy-admin-extra > summary').click();
          await assertLayout(page, width + ' point editor and expanded details');
          // Discard unsaved field edits by navigating sections. Never click publish here.
          for (const label of ['Входящие', 'Спрос по городам', 'География','Получатели','Назначение','Права доступа','Аудит']) {
            const button = page.locator('.buy-admin-tabs').getByRole('button', { name: label, exact: true });
            if (!(await button.isVisible())) await page.locator('.buy-admin-settings > summary').click();
            await button.click();
            await page.waitForTimeout(180);
            await assertLayout(page, width + ' Где купить / ' + label);
          }
        }
        if (label === 'Товары') {
          if (width <= 768 && await page.locator('.admin-table-stack').count()) {
            const title = page.locator('td[data-label="Название товара"]').first();
            await title.waitFor();
            assert.equal(await title.evaluate(el => getComputedStyle(el,'::before').content), '"Название товара"', 'Mobile record repeats its column label');
            checks++;
          }
          const edit = page.locator('.studio-catalog-actions').getByRole('button',{name:'Изменить',exact:true}).first();
          if (await edit.count()) await edit.click();
          else await page.getByRole('button', { name: 'Добавить товар', exact: true }).click();
          const dialog = page.locator('.admin-modal-window');
          await dialog.waitFor();
          for (const tab of await dialog.locator('.modal-tab-btn').all()) {
            await tab.click();
            await assertLayout(page, width + ' product / ' + await tab.innerText());
          }
          await dialog.locator('.close-btn').click();
        }
        if (label === 'Кабинеты') {
          await page.getByRole('button', { name: 'Создать кабинет', exact: true }).first().click();
          await assertLayout(page, width + ' partner form');
        }
      }
      // Test full-screen editor, its inspector and nested menus without saving.
      await navigate('Страницы');
      await page.locator('.studio-page-cover').first().click();
      await page.locator('.studio-builder').waitFor();
      await assertLayout(page, width + ' visual editor');
      await page.locator('.studio-block-row').first().click();
      await assertLayout(page, width + ' visual editor inspector');
      await page.screenshot({path: `${output}/${width}-builder.png`});
      await page.locator('.studio-add-block').click();
      await page.getByRole('heading',{name:'Добавить блок',exact:true}).waitFor();
      await assertLayout(page, width + ' block library dialog');
      await page.close();
      console.log(`CMS ${width}: sections, point editors, product tabs and page builder checked.`);
    }
    fs.writeFileSync(`${output}/results.json`, JSON.stringify({ checks, errors, findings }, null, 2));
    console.log(JSON.stringify({ checks, errors, findings }, null, 2));
    assert.deepEqual(errors, [], 'Runtime errors');
    assert.deepEqual(findings, [], 'Responsive layout findings');
  } finally { await browser.close(); await db.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
