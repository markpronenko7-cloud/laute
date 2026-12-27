// Browser + the real SQL RPC implementation on a disposable database.
// All writes are intercepted before reaching Supabase. External email is never called.
const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE_PATH || "playwright",
);
const assert = require("node:assert/strict");
const fs = require("node:fs");
const base = process.argv[2] || "http://127.0.0.1:5173/laute/";
(async () => {
  const { createBuyTestDatabase, buyFixtures, buyRpc } = await import(
    "./verify_where_to_buy.js"
  );
  const db = await createBuyTestDatabase();
  const fixtures = await buyFixtures(db);
  const browser = await chromium.launch({ channel: "chrome" });
  let checks = 0,
    failNext = false,
    failSearch = false;
  const check = (condition, msg) => {
    assert(condition, msg);
    checks++;
  };
  fs.mkdirSync(".temp/where-to-buy-qa", { recursive: true });
  const attach = async (page) => {
    await page.route("**/rest/v1/rpc/laute_buy", async (route) => {
      const { p_action, p_data, p_token } = route.request().postDataJSON();
      if (p_action === "search" && failSearch) {
        failSearch = false;
        await route.abort("failed");
        return;
      }
      if (p_action === "submit" && failNext) {
        failNext = false;
        await route.abort("failed");
        return;
      }
      try {
        const data = await buyRpc(db, p_action, p_data, p_token);
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(data),
        });
      } catch (error) {
        await route.fulfill({
          status: 400,
          contentType: "application/json",
          body: JSON.stringify({ message: error.message }),
        });
      }
    });
  };
  try {
    for (const [lang, width, height] of [
      ["ru", 390, 844],
      ["kz", 320, 740],
      ["en", 1440, 900],
      ["ru", 1280, 720],
      ["ru", 1366, 768],
      ["ru", 1440, 900],
      ["ru", 1536, 864],
      ["ru", 1920, 1080],
    ]) {
      const page = await browser.newPage({
        viewport: { width, height },
        reducedMotion: "reduce",
      });
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await attach(page);
      await page.addInitScript((lang) => {
        localStorage.setItem("laute_lang", lang);
        localStorage.setItem("laute_region", "kz");
      }, lang);
      await page.goto(base + "where-to-buy");
      check(await page.locator('.buy-heading').evaluate(el => getComputedStyle(el, '::before').backgroundImage.includes('laute-showroom.webp')), `${lang}: showroom photo behind heading`);
      check(await page.locator('.buy-water').count() === 0, `${lang}: no decorative water banner`);
      check(await page.locator('.buy-admin-add').count() === 0, `${lang}: public page has no administrative create action`);
      await page
        .locator(".buy-geography input")
        .fill("QA магазин и представитель");
      await page.locator(".buy-stores .buy-store").waitFor();
      check(
        (await page.locator(".buy-stores .buy-store").count()) === 1,
        `${lang}: store loaded`,
      );
      const rect = await page.locator(".buy-stores .buy-store").boundingBox();
      check(rect.y + 60 < height, `${lang}: store heading visible after city`);
      check(
        (await page.locator(".buy-page iframe").count()) === 0,
        `${lang}: map closed initially`,
      );
      await page.locator(".buy-stores .buy-store .buy-text-button").click();
      await page.locator(".buy-stores .buy-store iframe").waitFor();
      check(
        (await page.locator('.buy-stores .buy-store a[href^="tel:"]').count()) === 2,
        `${lang}: phone and call action`,
      );
      check(
        (await page.locator('.buy-stores .buy-store a[href*="/maps/dir/"]').count()) === 1,
        `${lang}: directions`,
      );
      check(
        (await page.locator(".buy-stores .buy-store .buy-hours").innerText()) ===
          "09:00–18:00",
        `${lang}: hours`,
      );
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth + 1,
      );
      check(!overflow, `${lang}: no horizontal overflow`);
      await page.screenshot({
        path: `.temp/where-to-buy-qa/${lang}-${width}.png`,
        fullPage: true,
      });
      await page.goto(base + "where-to-buy?country=KZ&city=" + encodeURIComponent("QA нет точек"));
      const requestButton = page.locator(".buy-result-card > .btn");
      await requestButton.waitFor();
      const requestRect = await requestButton.boundingBox();
      await page.screenshot({ path: `.temp/where-to-buy-qa/${lang}-${width}-no-stores.png`, fullPage: true });
      check(requestRect.y >= 0 && requestRect.y + requestRect.height <= height,
        `${lang}: enquiry button fully visible without scrolling (${requestRect.y + requestRect.height} / ${height})`);
      check(await requestButton.evaluate(el => {
        const r = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      }), `${lang}: enquiry button is not covered by the consultant`);
      await page.locator("#buy-city").click();
      check(await page.locator("#buy-city").evaluate(el => el === document.activeElement),
        `${lang}: city input receives focus directly`);
      failSearch = true;
      await page.locator("#buy-city").fill("QA нет точек retry");
      await page.locator(".buy-empty button").waitFor();
      await page.locator(".buy-empty button").click();
      await requestButton.waitFor();
      check(await requestButton.isVisible(), `${lang}: search recovers after retry`);

      await page.locator(".buy-geography select").selectOption("RU");
      const picker = page.locator(".buy-city-control > button");
      const cityField = page.locator("#buy-city");
      const list = page.getByRole("listbox");
      const cityOptions = list.getByRole("option");
      await picker.click();
      const noStoreCity = (await cityOptions.first().innerText()).trim();
      await cityField.press("ArrowDown");
      await cityField.press("Enter");
      check(await cityField.inputValue() === noStoreCity, `${lang} ${width}: select a city by keyboard after switching country`);
      await requestButton.waitFor();
      await picker.click();
      check(await list.evaluate(el => el.getBoundingClientRect().bottom <=
        document.querySelector(".buy-result-card").getBoundingClientRect().top),
        `${lang} ${width}: delivery message sits below the full city list`);
      const nextOption = cityOptions.last();
      const nextCity = (await nextOption.innerText()).trim();
      await nextOption.click();
      check(await cityField.inputValue() === nextCity, `${lang} ${width}: last city is clickable over empty results`);
      await page.close();
      check(errors.length === 0, `${lang}: no runtime errors: ${errors}`);
    }
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      reducedMotion: "reduce",
    });
    await attach(page);
    await page.addInitScript(() => {
      if (!localStorage.getItem("laute_region"))
        localStorage.setItem("laute_region", "kz");
      if (!localStorage.getItem("laute_lang"))
        localStorage.setItem("laute_lang", "ru");
    });
    await page.goto(base + "where-to-buy");
    const city = page.locator(".buy-geography input");
    for (const [name, stores, button] of [
      ["QA магазин и представитель", 1, null],
      ["QA магазин", 2, null],
      ["QA представитель", 0, "Спросить представителя"],
      ["QA нет точек", 0, "Узнать о доставке"],
    ]) {
      await city.fill(name);
      await page.waitForFunction(
        () =>
          document.querySelector(".buy-results")?.getAttribute("aria-busy") ===
          "false",
      );
      check(
        (await page.locator(".buy-stores .buy-store").count()) === stores,
        `Retail combination ${name}`,
      );
      if (button)
        check(
          await page
            .getByRole("button", { name: button, exact: true })
            .isVisible(),
          `CTA ${button}`,
        );
    }
    // Reopening the picker must never filter options by the selected city or sales mode.
    await city.fill("Алматы");
    const picker = page.locator(".buy-city-control > button");
    await picker.click();
    const kzOptions = await page.getByRole("option").allTextContents();
    check(kzOptions.includes("Алматы") && kzOptions.includes("Усть-Каменогорск"), "KZ directory shows both cities after Almaty is selected");
    await page.getByRole("option", {name: "Усть-Каменогорск", exact: true}).click();
    await picker.click();
    check(JSON.stringify(await page.getByRole("option").allTextContents()) === JSON.stringify(kzOptions), "Reopening preserves the full city list");
    await city.press("Escape");
    await page.getByRole("button", {name: "Купить оптом", exact: true}).click();
    await picker.click();
    check(JSON.stringify(await page.getByRole("option").allTextContents()) === JSON.stringify(kzOptions), "Wholesale and retail use the same city directory");
    await city.press("Escape");
    for (const [country, expected] of [["RU", ["Новосибирск", "Томск", "Москва"]], ["CN", ["Вэньчжоу"]], ["US", ["Майами"]]]) {
      await page.locator(".buy-geography select").selectOption(country);
      check(!(await city.inputValue()), country + ": incompatible city is not carried over");
      await picker.click();
      const options = await page.getByRole("option").allTextContents();
      check(expected.every(name => options.includes(name)) && !options.includes("Алматы"), country + ": cities depend only on country");
      await page.getByRole("option", {name: expected[0], exact: true}).click();
      await picker.click();
      check((await page.getByRole("option").count()) === options.length, country + ": selecting a city does not remove alternatives");
      await city.press("Escape");
    }
    await page.locator(".buy-geography select").selectOption("AE");
    await city.fill("QA free city");
    check(await picker.isDisabled(), "Country without a directory supports free city input");
    await page.locator(".buy-geography select").selectOption("KZ");
    check((await city.inputValue()) === "Усть-Каменогорск", "Returning to a country restores only its own city");
    const query = new URLSearchParams({
      country: "KZ",
      city: "QA неизвестный город",
      article: "TRUMP101GQ",
      model: "Trump",
      product_url: "https://example.invalid/catalog?product=TRUMP101GQ",
    });
    await page.goto(base + "where-to-buy?" + query);
    await page
      .getByRole("button", { name: "Узнать о доставке", exact: true })
      .click();
    check(
      (await page.locator(".buy-form input").first().inputValue()) ===
        "TRUMP101GQ",
      "Product SKU prefilled",
    );
    await page
      .locator(
        ".header-container:not(.header-measure) .header-lang-dropdown>.select-trigger",
      )
      .click();
    await page
      .locator(".lang-panel button")
      .filter({ hasText: "English" })
      .click();
    check(
      (await page.locator(".buy-geography select").inputValue()) === "KZ",
      "Changing language keeps country",
    );
    await page.locator(".buy-form-row select").selectOption("email");
    await page
      .locator(".buy-form input[type=email]")
      .fill("qa-browser@example.invalid");
    await page.locator(".buy-form input[type=checkbox]").check();
    failNext = true;
    await page
      .locator(".buy-form button[type=submit], .buy-form>button")
      .click();
    await page.locator(".buy-error").waitFor();
    check(
      (await page.locator(".buy-form input[type=email]").inputValue()) ===
        "qa-browser@example.invalid",
      "Contact retained on failed request",
    );
    check(
      (await page.locator(".buy-form input").first().inputValue()) ===
        "TRUMP101GQ",
      "SKU retained on error",
    );
    await page.locator(".buy-form>button").click();
    await page.locator(".buy-success").waitFor();
    check(
      (
        await db.query(
          "select count(*)::integer n from laute_buy_private.requests",
        )
      ).rows[0].n === 1,
      "One saved request after retry",
    );
    const saved = (await db.query("select * from laute_buy_private.requests"))
      .rows[0];
    check(
      saved.country === "KZ" &&
        saved.sku === "TRUMP101GQ" &&
        saved.city === "QA неизвестный город",
      "Server snapshot of free-input city and product",
    );
    await page.screenshot({
      path: ".temp/where-to-buy-qa/success-mobile.png",
      fullPage: true,
    });
    // Admin UI backed by the same SQL database, using a scoped password-only staff session.
    const password = "QA-admin-browser-" + crypto.randomUUID();
    await buyRpc(db, "save_staff", {
      name: "QA browser administrator",
      role: "admin",
      territories: [],
      active: true,
      password,
    });
    const login = (
      await db.query("select public.laute_buy_login($1) result", [password])
    ).rows[0].result;
    await page.route('**/functions/v1/laute-service', route => route.fulfill({json:login}));
    const signIn = async () => {
      await page.locator('input[type=password]').first().fill(password);
      await page.locator('button[type=submit]').first().click();
    };
    await page.goto(base + "admin");
    await signIn();
    await page
      .getByRole("heading", { name: "Где купить", exact: true })
      .waitFor();
    // Effective CSS viewports simulate the space available at 125/150/200% zoom.
    // This is layout coverage; native browser zoom still needs a manual check.
    for (const [width, height] of [[1280,720],[1366,768],[1440,900],[1536,864],[1920,1080],[390,844]]) {
      for (const scale of [1, 1.25, 1.5, 2]) {
        await page.setViewportSize({ width: Math.floor(width / scale), height: Math.floor(height / scale) });
        const add = page.getByRole('button', { name: 'Добавить точку', exact: true });
        await add.scrollIntoViewIfNeeded();
        check(await add.evaluate(el => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.left >= 0 && r.right <= innerWidth + 1 && r.top >= 0 && r.bottom <= innerHeight + 1 && el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        }), `CMS create action reachable: ${width}x${height} at ${scale}`);
        await add.click();
        await page.locator('.buy-admin-editor').waitFor();
        check(await page.locator('.buy-admin-editor').evaluate(el => el.contains(document.activeElement)), 'New editor receives keyboard focus');
        check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'CMS has no horizontal overflow');
        await page.locator('.buy-admin-editor-title').getByRole('button', { name: 'Закрыть', exact: true }).click();
      }
    }
    await page.setViewportSize({ width: 390, height: 844 });
    const draftWarehouse = (await buyRpc(db, "config")).points.find(p => p.territory_id === "almaty");
    await page.getByRole("button", {name: draftWarehouse.data.name, exact: false}).click();
    check(!(await page.getByLabel("Точное место на карте (необязательно)").isVisible()), "Coordinates are hidden in optional details");
    await page.getByLabel("Название на сайте", {exact: true}).fill("QA retail warehouse");
    await page.getByLabel("Адрес точки", {exact: true}).fill("QA Almaty address");
    await page.getByLabel("Телефон для покупателей", {exact: true}).fill("+70000000000");
    await page.getByLabel("Время работы", {exact: true}).fill("09:00–18:00");
    await page.getByLabel("Розничные продажи", {exact: true}).check();
    await page.getByLabel("Опт", {exact: true}).check();
    await page.getByLabel("Публикация", {exact: true}).selectOption("published");
    await page.locator(".buy-admin-primary").click();
    await page.getByRole("status").filter({hasText: "Сохранено и опубликовано"}).waitFor();
    const almaty = await buyRpc(db, "search", {country: "KZ", city: "Алматы", type: "retail"}, null);
    check(almaty.stores[0].kind === "warehouse" && almaty.stores[0].data.functions.includes("storage"), "CMS enables retail and wholesale without erasing the warehouse role");
    await page
      .getByRole("button", { name: "QA Store 1", exact: false })
      .click();
    await page.getByLabel("Публикация", { exact: true }).selectOption("hidden");
    await page.locator(".buy-admin-editor button.buy-admin-primary").click();
    await page.getByRole("status").filter({ hasText: "Сохранено" }).waitFor();
    await page.screenshot({
      path: ".temp/where-to-buy-qa/cms-mobile.png",
      fullPage: true,
    });
    await page.goto(
      base +
        "where-to-buy?country=KZ&city=" +
        encodeURIComponent("QA магазин и представитель"),
    );
    await page
      .getByRole("button", { name: "Ask a representative", exact: true })
      .waitFor();
    check(
      (await page.locator(".buy-stores .buy-store").count()) === 0,
      "CMS hide immediately removes store; request remains",
    );
    await page.goto(base + "admin?buy_request=" + saved.id);
    await signIn();
    await page.locator(".buy-admin-detail").waitFor();
    check(
      (await page.locator(".buy-admin-detail").innerText()).includes(
        saved.number,
      ),
      "Authorized deep link opens request",
    );
    await page
      .getByLabel("Статус", { exact: true })
      .last()
      .selectOption("in_progress");
    await page
      .getByRole("button", { name: "Сохранить изменения", exact: true })
      .click();
    await page
      .getByRole("status")
      .filter({ hasText: "Обращение обновлено" })
      .waitFor();
    await page
      .getByRole("button", { name: "Спрос по городам", exact: true })
      .click();
    await page.waitForFunction(() =>
      document.querySelector(".buy-admin-table tbody tr"),
    );
    check(
      (await page.locator(".buy-admin-table").innerText()).includes(
        "TRUMP101GQ",
      ),
      "Demand UI shows model",
    );
    check(
      !(await page.locator(".buy-admin-table").innerText()).includes(
        "qa-browser@example.invalid",
      ),
      "Aggregates contain no client email",
    );
    // Business entry defaults to wholesale and passes geography to the partnership section.
    await page.goto(base + "where-to-buy?type=wholesale&country=RU&city=Tomsk");
    await page
      .getByRole("button", { name: "Request wholesale pricing", exact: true })
      .last()
      .waitFor();
    check(
      (await page
        .locator(".buy-tabs button[aria-pressed=true]")
        .innerText()) === "Buy wholesale",
      "Business link defaults to wholesale",
    );
    await page.getByRole("button", {name: "Request wholesale pricing", exact: true}).click();
    await page.getByLabel("Company", {exact: true}).fill("QA wholesale company");
    await page.locator(".buy-form-row select").selectOption("email");
    await page.locator(".buy-form input[type=email]").fill("wholesale@example.invalid");
    await page.locator(".buy-form input[type=checkbox]").check();
    await page.locator(".buy-form > button").click();
    await page.locator(".buy-success").waitFor();
    const wholesale = (await db.query("select company,city,type from laute_buy_private.requests where type='wholesale'")).rows;
    check(wholesale.length === 1 && wholesale[0].company === "QA wholesale company" && wholesale[0].city === "Tomsk", "Wholesale pricing form saves company, contact and geography");
    await page.locator(".buy-links a").first().click();
    check(
      new URL(page.url()).searchParams.get("city") === "Tomsk",
      "Partnership link preserves city",
    );
    check(
      (await page.locator("input[name=territory]").inputValue()) === "Tomsk",
      "Partnership form prefilled",
    );
    await page.goto(base + 'contacts');
    await page.locator('.contacts-page-wrap .buy-store').first().waitFor();
    check((await page.locator('.contacts-page-wrap').innerText()).includes('LAUTE manufacturing'), 'Published factory contact is visible');
    check(!(await page.locator('.contacts-page-wrap').innerText()).includes('роль и деловой контакт требуют подтверждения'), 'Draft Miami contact stays private');
    await page.close();
    console.log(
      `Where to buy browser: ${checks} assertions passed; mobile + laptop matrix and scaled CSS viewports; all writes isolated.`,
    );
  } finally {
    await browser.close();
    await db.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
