// Full server acceptance checks against disposable PostgreSQL, never production recipients.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { deliverNotification } from "../supabase/functions/laute-buy-notifications/delivery.js";
const runtime = path.resolve(
  process.env.PGLITE_MODULE_PATH ||
    ".temp/qa/node_modules/@electric-sql/pglite",
);
const { PGlite } = await import(
  pathToFileURL(path.join(runtime, "dist/index.js"))
);
const { pgcrypto } = await import(
  pathToFileURL(path.join(runtime, "dist/contrib/pgcrypto.js"))
);

export async function createBuyTestDatabase() {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(`create schema extensions;create extension pgcrypto with schema extensions;
 create role anon;create role authenticated;create role service_role;
 create table public.laute_admin_sessions(token text primary key,expires_at timestamptz);
 insert into public.laute_admin_sessions values('qa-admin',now()+interval '1 hour');
 create function public.laute_check_session(text) returns boolean language sql as $$select exists(select 1 from laute_admin_sessions where token=$1 and expires_at>now())$$;
 create function public.laute_login(text,text) returns jsonb language sql as $$select '{"success":false,"error":"Неверный пароль"}'::jsonb$$;`);
  await db.exec(
    await fs.readFile(
      "supabase/migrations/20261127144737_where_to_buy.sql",
      "utf8",
    ),
  );
  await db.exec(await fs.readFile("supabase/migrations/20261129102326_clarify_buy_publication.sql", "utf8"));
  return db;
}
export const buyRpc = (db, action, data = {}, token = "qa-admin") =>
  db
    .query("select public.laute_buy($1,$2,$3) result", [
      action,
      token,
      JSON.stringify(data),
    ])
    .then((r) => r.rows[0].result);
export async function buyFixtures(db) {
  const rpc = (action, data) => buyRpc(db, action, data);
  const config = await rpc("config");
  const recipient = async (name) =>
    (
      await rpc("save_recipient", {
        name,
        public_label: { ru: name, kz: name, en: name },
        active: true,
        channel: "cms",
      })
    ).item;
  const sergey = await recipient("QA Сергей"),
    evgeny = await recipient("QA Евгений");
  for (const [id, recipient_id] of [
    ["novosibirsk", sergey.id],
    ["tomsk", evgeny.id],
  ]) {
    const rule = config.rules.find(
      (r) => r.type === "wholesale" && r.territory_id === id,
    );
    await rpc("save_rule", { ...rule, recipient_id, active: true });
  }
  for (const [id, ru] of [
    ["QA-BOTH", "QA магазин и представитель"],
    ["QA-STORE", "QA магазин"],
    ["QA-REP", "QA представитель"],
    ["QA-NONE", "QA нет точек"],
  ]) {
    await rpc("save_territory", {
      id,
      kind: "city",
      parent_id: "KZ-ALM",
      country: "KZ",
      names: { ru, kz: ru, en: ru },
      aliases: [],
      active: true,
    });
  }
  const point = async (territory_id, kind, name) =>
    (
      await rpc("save_point", {
        territory_id,
        kind,
        status: "published",
        data: {
          name,
          address: "QA test address",
          hours: "09:00–18:00",
          phone: "+70000000000",
          email: "qa@example.invalid",
          lat: 43.25,
          lng: 76.92,
          pickup: false,
          functions: [kind === "store" ? "retail" : "representative"],
        },
      })
    ).item;
  const storeBoth = await point("QA-BOTH", "store", "QA Store 1");
  await point("QA-BOTH", "office", "QA Representative");
  const store = await point("QA-STORE", "store", "QA Store 2");
  await point("QA-STORE", "store", "QA Store 3");
  await point("QA-REP", "office", "QA Only Representative");
  return { sergey, evgeny, store, storeBoth };
}

async function verify() {
  const db = await createBuyTestDatabase();
  let checks = 0;
  const check = (value, msg) => {
    assert.ok(value, msg);
    checks++;
  };
  const rpc = (action, data = {}, token = "qa-admin") =>
    buyRpc(db, action, data, token);
  const denied = async (action, data = {}, token = null) => {
    await assert.rejects(rpc(action, data, token));
    checks++;
  };
  const worker = async (action, data = {}) => {
    const key = (
      await db.query("select secret from laute_buy_private.worker_config")
    ).rows[0].secret;
    return (
      await db.query("select public.laute_buy_notifications($1,$2,$3) result", [
        action,
        key,
        JSON.stringify(data),
      ])
    ).rows[0].result;
  };
  try {
    const { sergey, evgeny, store, storeBoth } = await buyFixtures(db);
    // 01 / 02: independent stores, all four retail combinations and live publication.
    const search = (city) =>
      rpc("search", { country: "KZ", city, type: "retail" }, null);
    const both = await search("QA магазин и представитель");
    check(
      both.stores.length === 1 && both.has_representative,
      "Store + representative",
    );
    const onlyStore = await search("QA магазин");
    check(
      onlyStore.stores.length === 2 && !onlyStore.has_representative,
      "Multiple stores, no representative",
    );
    const onlyRep = await search("QA представитель");
    check(
      onlyRep.stores.length === 0 && onlyRep.has_representative,
      "Representative only",
    );
    const noPoints = await search("QA нет точек");
    check(
      noPoints.stores.length === 0 && !noPoints.has_representative,
      "No local points",
    );
    // Published contacts are useful even if the location does not sell goods.
    const warehouseDraft = (await rpc("save_point", {
      territory_id: "almaty", kind: "warehouse", status: "draft",
      data: { name: "QA Almaty warehouse", address: "QA address", email: "warehouse@example.invalid", functions: ["storage"], names: {ru: "", kz: "", en: ""} },
    })).item;
    check((await search("Алматы")).contacts.length === 0, "Draft contacts are never public");
    const warehouse = (await rpc("save_point", {...warehouseDraft, status: "published"})).item;
    const local = await search("Алматы");
    check(local.contacts[0].data.email === "warehouse@example.invalid" && local.stores.length === 0,
      "Storage contacts visible without inventing retail sales");
    check((await rpc("search", {country: "KZ", city: "Almaty", type: "wholesale"}, null)).contacts[0].id === warehouse.id,
      "Wholesale scenario includes local published contacts and resolves aliases");
    await denied("save_point", {...warehouse, data: {...warehouse.data, functions: ["storage", "retail"]}}, "qa-admin");
    const sellingWarehouse = (await rpc("save_point", {...warehouse, data: {...warehouse.data,
      phone: "+70000000000", hours: "09:00–18:00", functions: ["storage", "retail", "wholesale"]}})).item;
    check((await search("Алматы")).stores[0].kind === "warehouse", "Explicit retail capability works independently of building type");
    check((await rpc("simulate", {country: "KZ", city: "Алматы", type: "retail"})).route.has_store,
      "Routing snapshot agrees with retail search");
    await denied("save_point", {...sellingWarehouse, data: {...sellingWarehouse.data, phone: "", email: "", functions: ["storage"]}}, "qa-admin");
    await rpc("save_point", {...sellingWarehouse, status: "hidden"});
    check((await search("Алматы")).contacts.length === 0 && (await search("Алматы")).stores.length === 0,
      "Hidden locations disappear from both sales and contacts");
    await rpc("save_point", { ...store, status: "hidden" });
    const hidden = await search("QA магазин");
    check(
      hidden.stores.length === 1,
      "Hiding one store removes only that store",
    );
    check(
      (await search("QA магазин и представитель")).stores.length === 1,
      "Other cities unaffected",
    );
    check(
      !JSON.stringify(await rpc("contacts", {}, null)).includes(
        "условия посещения требуют",
      ),
      "Unpublished warehouse hidden",
    );
    // 03: arbitrary city, preserved source SKU, immutable assignment, deduplication.
    const payload = {
      country: "KZ",
      city: "QA неизвестный город",
      type: "retail",
      sku: "TRUMP101GQ",
      model: "Trump",
      product_url: "https://example.invalid/catalog?product=TRUMP101GQ",
      language: "en",
      source: "catalog_product",
      channel: "email",
      contact: "qa@example.invalid",
      consent: true,
      idempotency_key: crypto.randomUUID(),
    };
    const [first, second] = await Promise.all([
      rpc("submit", payload, null),
      rpc("submit", payload, null),
    ]);
    check(
      first.number === second.number,
      "Duplicate submission returns the same number",
    );
    const requests = await rpc("requests");
    const request = requests.requests.find((r) => r.number === first.number);
    check(
      request.country === "KZ" &&
        request.city === payload.city &&
        request.sku === "TRUMP101GQ" &&
        request.language === "en",
      "Original city/SKU/language preserved",
    );
    check(
      request.assigned_recipient === "00000000-0000-4000-8000-000000000003",
      "Unknown Kazakh city assigned to KZ queue",
    );
    check(
      (
        await db.query(
          "select count(*)::integer n from laute_buy_private.outbox",
        )
      ).rows[0].n === 1,
      "One outbox event",
    );
    await denied(
      "submit",
      { ...payload, contact: "other@example.invalid" },
      null,
    );
    for (const bad of [
      { contact: "bad" },
      { consent: false },
      { country: "unknown" },
      { channel: "fax" },
      { language: "de" },
      { company: "", type: "wholesale" },
      { idempotency_key: undefined },
    ])
      await denied(
        "submit",
        {
          ...payload,
          ...bad,
          idempotency_key:
            bad.idempotency_key === undefined &&
            Object.hasOwn(bad, "idempotency_key")
              ? undefined
              : crypto.randomUUID(),
        },
        null,
      );
    // 04: city -> region -> country -> international, inactive recipient, substitution.
    const simulate = (country, city, type = "wholesale") =>
      rpc("simulate", { country, city, type }).then((r) => r.route);
    check(
      (await simulate("RU", "Томск")).recipient_id === evgeny.id,
      "Tomsk -> Evgeny",
    );
    check(
      (await simulate("RU", "Novosibirsk")).recipient_id === sergey.id,
      "Novosibirsk -> Sergey",
    );
    let cfg = await rpc("config");
    const tomRule = cfg.rules.find(
      (r) => r.type === "wholesale" && r.territory_id === "tomsk",
    );
    await rpc("save_rule", { ...tomRule, active: false });
    check(
      (await simulate("RU", "Томск")).level === "RU",
      "Disabled city rule falls back to active country",
    );
    await rpc("save_rule", {
      type: "wholesale",
      territory_id: "RU-TOM",
      recipient_id: evgeny.id,
      active: true,
      ...cfg.rules.find(
        (r) => r.type === "wholesale" && r.territory_id === "RU-TOM",
      ),
    });
    cfg = await rpc("config");
    let regionRule = cfg.rules.find(
      (r) => r.type === "wholesale" && r.territory_id === "RU-TOM",
    );
    await rpc("save_rule", {
      ...regionRule,
      recipient_id: evgeny.id,
      active: true,
    });
    check(
      (await simulate("RU", "Tomsk")).level === "RU-TOM",
      "Region fallback",
    );
    check(
      (await simulate("OTHER", "QA arbitrary")).level === "international",
      "International fallback",
    );
    await rpc("save_recipient", {
      ...evgeny,
      absent: true,
      substitute_id: sergey.id,
    });
    check(
      (await simulate("RU", "Томск")).recipient_id === sergey.id,
      "Absent recipient uses active replacement",
    );
    cfg = await rpc("config");
    await rpc("save_recipient", {
      ...cfg.recipients.find((r) => r.id === evgeny.id),
      active: false,
      absent: false,
      substitute_id: "",
    });
    check(
      (await simulate("RU", "Томск")).level === "RU",
      "Inactive recipient skipped",
    );
    await denied(
      "save_rule",
      {
        type: "retail",
        territory_id: "KZ",
        recipient_id: sergey.id,
        active: true,
      },
      "qa-admin",
    );
    cfg = await rpc("config");
    const global = cfg.recipients.find(
      (r) => r.id === "00000000-0000-4000-8000-000000000001",
    );
    await denied("save_recipient", { ...global, active: false }, "qa-admin");
    const globalRule = cfg.rules.find(
      (r) => r.type === "retail" && r.territory_id === null,
    );
    await denied("save_rule", { ...globalRule, active: false }, "qa-admin");
    // 05: separate roles and direct-ID protections; no redeployment to publish a point.
    const makeStaff = async (name, role, recipient_id, territories = []) => {
      const password = "QA-only-password-" + crypto.randomUUID();
      const item = (
        await rpc("save_staff", {
          name,
          role,
          recipient_id,
          territories,
          password,
          active: true,
        })
      ).item;
      const login = (
        await db.query("select public.laute_buy_login($1) result", [password])
      ).rows[0].result;
      check(
        login.success && !JSON.stringify(item).includes("password_hash"),
        "Password-only staff login without hash disclosure",
      );
      return { item, token: login.token };
    };
    const manager = await makeStaff("QA foreign manager", "manager", sergey.id);
    const kzManager = await makeStaff(
      "QA KZ manager",
      "manager",
      request.assigned_recipient,
    );
    const editor = await makeStaff("QA editor", "editor", null, ["KZ"]);
    const supervisor = await makeStaff("QA supervisor", "supervisor", null, [
      "KZ",
    ]);
    await denied("request", { id: request.id }, manager.token);
    await denied(
      "update_request",
      { id: request.id, revision: 1, status: "in_progress" },
      manager.token,
    );
    check(
      (await rpc("requests", {}, manager.token)).total === 0,
      "Foreign manager list empty",
    );
    check(
      (await rpc("request", { id: request.id }, kzManager.token)).request
        .contact === payload.contact,
      "Assigned manager reads contact",
    );
    await denied("config", {}, "fake");
    await denied("requests", {}, editor.token);
    await denied("save_rule", { ...globalRule }, kzManager.token);
    await denied(
      "save_point",
      { ...storeBoth, status: "published" },
      editor.token,
    );
    await rpc(
      "save_point",
      {
        ...storeBoth,
        status: "draft",
        data: { ...storeBoth.data, name: "QA unpublished editor change" },
      },
      editor.token,
    );
    check(
      (await search("QA магазин и представитель")).stores[0].data.name ===
        storeBoth.data.name,
      "Editor draft does not change published point",
    );
    cfg = await rpc("config");
    const staged = cfg.points.find((p) => p.id === storeBoth.id);
    await rpc("save_point", { ...staged, status: "published" });
    check(
      (await search("QA магазин и представитель")).stores[0].data.name ===
        "QA unpublished editor change",
      "CMS publication immediately visible via public read",
    );
    await rpc(
      "update_request",
      {
        id: request.id,
        revision: 1,
        status: "in_progress",
        note: "QA working",
      },
      kzManager.token,
    );
    await denied(
      "update_request",
      { id: request.id, revision: 1, status: "closed", outcome: "purchase" },
      kzManager.token,
    );
    await denied(
      "update_request",
      { id: request.id, revision: 2, status: "closed" },
      kzManager.token,
    );
    await rpc(
      "update_request",
      {
        id: request.id,
        revision: 2,
        status: "closed",
        outcome: "purchase",
        note: "QA done",
      },
      supervisor.token,
    );
    check(
      (await rpc("request", { id: request.id })).request.snapshot
        .recipient_id === request.snapshot.recipient_id,
      "History assignment unchanged",
    );
    await denied("demand", {}, kzManager.token);
    check(
      (await rpc("demand", {}, supervisor.token)).rows.length === 1,
      "Supervisor scoped aggregation",
    );
    // 06: durable notifications; exhausted retry, replay and exactly-once demand.
    const external = (
      await rpc("save_recipient", {
        name: "QA external",
        public_label: {},
        active: true,
        channel: "webhook",
        notification_address: "https://example.invalid/hook",
      })
    ).item;
    await db.query(
      "update laute_buy_private.outbox set recipient_id=$1 where request_id=$2",
      [external.id, request.id],
    );
    let last;
    for (let i = 0; i < 5; i++) {
      const job = (await worker("claim")).job;
      check(
        job.number === first.number,
        "Worker preserves saved enquiry number",
      );
      await assert.rejects(
        deliverNotification(
          job,
          () => "",
          async () => new Response("", { status: 503 }),
        ),
      );
      checks++;
      await worker("complete", {
        id: job.id,
        lease: job.lease,
        delivered: false,
        error: "QA simulated delivery failure",
      });
      await db.exec(
        "update laute_buy_private.outbox set next_attempt=now()-interval '1 second'",
      );
      last = job;
    }
    let card = await rpc("request", { id: request.id });
    check(
      card.notifications[0].state === "failed" &&
        card.notifications[0].attempts === 5,
      "Exhaustion visible in CMS",
    );
    check(
      (await rpc("demand")).rows.reduce(
        (sum, r) => sum + Number(r.count),
        0,
      ) === 1,
      "Demand counts enquiry once",
    );
    await rpc("retry_notification", { id: request.id });
    const retried = (await worker("claim")).job;
    check(retried.id === last.id, "Retry uses stable provider idempotency ID");
    let captured;
    await deliverNotification(
      retried,
      () => "",
      async (url, options) => {
        captured = options;
        return new Response("", { status: 200 });
      },
    );
    check(
      captured.headers["Idempotency-Key"] === last.id &&
        !captured.body.includes(payload.contact),
      "Notification idempotency and minimal data",
    );
    await worker("complete", {
      id: retried.id,
      lease: retried.lease,
      delivered: true,
    });
    const stale = await worker("complete", {
      id: last.id,
      lease: last.lease,
      delivered: false,
      error: "old worker",
    });
    check(stale.stale, "Stale completion cannot overwrite success");
    card = await rpc("request", { id: request.id });
    check(
      card.notifications[0].state === "delivered" &&
        card.events.some((e) => e.kind === "notification_retry"),
      "Replay and event history",
    );
    await assert.rejects(
      deliverNotification({ ...retried, channel: "email" }, () => ""),
    );
    checks++;
    await db.exec("set role anon");
    await assert.rejects(db.query("select * from laute_buy_private.requests"));
    checks++;
    await assert.rejects(
      db.query("select public.laute_buy_notifications('claim','wrong','{}')"),
    );
    checks++;
    const pub = await rpc(
      "search",
      { country: "KZ", city: "QA нет точек", type: "retail" },
      null,
    );
    check(
      !JSON.stringify(pub).includes("notification_address"),
      "Public response has no internal delivery addresses",
    );
    await db.exec("reset role");
    await denied(
      "save_point",
      {
        ...storeBoth,
        data: { ...storeBoth.data, names: { ru: { unsafe: "object" } } },
      },
      "qa-admin",
    );
    await denied(
      "save_recipient",
      { ...global, public_label: { ru: { unsafe: "object" } } },
      "qa-admin",
    );
    await denied(
      "save_territory",
      {
        id: "QA-invalid",
        kind: "city",
        parent_id: "KZ",
        country: "KZ",
        names: { ru: "x", kz: "x", en: "x" },
        aliases: [{}],
        active: true,
      },
      "qa-admin",
    );
    await denied(
      "update_request",
      { id: request.id, revision: 3, recipient_id: sergey.id },
      supervisor.token,
    );
    for (let i = 0; i < 11; i++)
      await db.query("select public.laute_buy_login($1)", [
        "QA definitely incorrect",
      ]);
    const locked = (
      await db.query("select public.laute_buy_login($1) result", [
        "QA definitely incorrect",
      ])
    ).rows[0].result;
    check(
      !locked.success && locked.error.includes("15 минут"),
      "Staff password-only entry rate limited",
    );
    check(
      (await rpc("audit")).audit.length > 0,
      "Configuration audit recorded",
    );
    console.log(
      `Where to buy: ${checks} assertions passed (disposable PostgreSQL; no real mail sent).`,
    );
  } finally {
    await db.close();
  }
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  await verify();
