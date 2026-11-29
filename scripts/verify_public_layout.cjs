const { chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const base = process.argv[2] || 'http://127.0.0.1:5174/laute/';
fs.mkdirSync('.temp/public-layout-qa', {recursive:true});
(async () => {
  const browser = await chromium.launch({channel:'chrome'});
  const findings = [], errors = [];
  let checks = 0;
  try {
    for (const lang of ['ru','kz','en']) {
      const page = await browser.newPage({reducedMotion:'reduce'});
      page.on('pageerror', e => errors.push(e.message));
      await page.addInitScript(lang => {localStorage.setItem('laute_lang',lang);localStorage.setItem('laute_region','kz');},lang);
      for (const route of ['', 'where-to-buy?country=KZ&city='+encodeURIComponent('Алматы'), 'catalog','company','partners','service','contacts']) {
        await page.goto(base+route);
        if (!route) {
          await page.getByRole('tab',{name:/Слайд 2:/}).click();
          await page.waitForFunction(() => document.querySelector('.hero-slide.is-active .hero-slide-bg')?.style.backgroundImage.includes('hero-shower-scene'));
          checks++;
        }
        for (const [width,height] of [[320,740],[390,844],[768,1024],[1440,900],[1920,1080],[844,390]]) {
          await page.setViewportSize({width,height});
          await page.evaluate(() => {scrollTo(0,0);document.querySelectorAll('.reveal-on-scroll').forEach(el=>el.classList.add('is-visible'));});
          const overflow = await page.evaluate(() => {
            const issues=[];
            if(document.documentElement.scrollWidth>innerWidth+1)issues.push('document');
            for(const el of document.querySelectorAll('main h1, main h2, main h3, main p, main .btn, main label, footer a')) {
              const r=el.getBoundingClientRect();
              if(!r.width||!r.height||el.closest('[aria-hidden=true]')||getComputedStyle(el).visibility==='hidden')continue;
              let inCarousel=false;
              for(let p=el.parentElement;p&&p!==document.body;p=p.parentElement) {
                if(/auto|scroll/.test(getComputedStyle(p).overflowX)&&p.tagName!=='MAIN') {inCarousel=true;break;}
              }
              if(inCarousel)continue;
              if(r.left < -2 || r.right > innerWidth+2)issues.push(el.tagName+'.'+el.className);
            }
            return [...new Set(issues)].slice(0,10);
          });
          if(overflow.length)findings.push({lang,route,width,height,overflow});
          checks++;
          if(!route && lang==='ru' && [320,390,1440].includes(width)) await page.screenshot({path:`.temp/public-layout-qa/hero-${width}.png`,fullPage:false});
        }
        if(!route) {
          await page.setViewportSize({width:1440,height:900});
          await page.locator('#hero-slide2-btn').click();
          assert(page.url().includes('catalog'), 'Second slide CTA opens catalog');
          checks++;
        }
      }
      await page.close();
    }
    fs.writeFileSync('.temp/public-layout-qa/results.json',JSON.stringify({checks,errors,findings},null,2));
    console.log(JSON.stringify({checks,errors,findings},null,2));
    assert.deepEqual(errors,[]);
    assert.deepEqual(findings,[]);
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
