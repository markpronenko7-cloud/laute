import React, { useCallback, useEffect, useState } from "react";
import { buyApi, territoryName, demandCsv } from "../services/whereToBuyApi";
import { useApp } from "../context/AppContext";
import { logoutAdmin } from "../services/adminApi";
import "./where-to-buy-admin.css";

const types = {
  retail: "Розница",
  wholesale: "Опт",
  partnership: "Партнёрство",
};
const statuses = { new: "Новая", in_progress: "В работе", closed: "Закрыта" };
const pointKinds = {
  store: "Магазин",
  office: "Представительство",
  warehouse: "Склад",
  factory: "Производство",
};
const pointStatuses = {
  draft: "Черновик",
  published: "Опубликован",
  hidden: "Скрыт",
  archived: "Архив",
};
const roles = {
  admin: "Администратор",
  editor: "Территориальный редактор",
  manager: "Менеджер назначенных заявок",
  supervisor: "Территориальный руководитель",
};
const outcomes = {
  purchase: "Покупка",
  partner: "Передано партнёру",
  delivery_unavailable: "Доставка невозможна",
  other: "Другое",
};
const functions = {
  retail: "Розничные продажи",
  representative: "Представитель",
  wholesale: "Опт",
  storage: "Хранение",
  manufacturing: "Производство",
  factory_supply: "Заводские поставки",
};
const sections = {
  points: "Точки и контакты",
  territories: "География",
  recipients: "Получатели",
  rules: "Назначение",
  requests: "Входящие",
  demand: "Спрос по городам",
  staff: "Права доступа",
  audit: "Аудит",
};
const date = (value) => new Date(value).toLocaleString("ru-RU");
const Field = ({ label, children, ...props }) => (
  <label className="buy-admin-field">
    <span>{label}</span>
    {children || <input aria-label={label} {...props} />}
  </label>
);
const Select = ({ label, value, onChange, options, empty, ...props }) => (
  <Field label={label}>
    <select
      aria-label={label}
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value)}
      {...props}
    >
      {empty !== undefined && <option value="">{empty}</option>}
      {Object.entries(options).map(([key, title]) => (
        <option key={key} value={key}>
          {title}
        </option>
      ))}
    </select>
  </Field>
);
const Toggle = ({ label, value, onChange }) => (
  <label className="buy-admin-toggle">
    <input
      type="checkbox"
      checked={!!value}
      onChange={(e) => onChange(e.target.checked)}
    />
    {label}
  </label>
);

export function WhereToBuyAdmin({ standalone = false }) {
  const { adminSession, setAdminSession, navigateTo, reloadGeography } =
    useApp();
  const logoutAdminSession = async () => {
    await logoutAdmin();
    setAdminSession(null);
  };
  const [config, setConfig] = useState(null),
    [section, setSection] = useState(
      new URLSearchParams(location.search).has("buy_request")
        ? "requests"
        : "points",
    );
  const [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [edit, setEdit] = useState(null),
    [preview, setPreview] = useState(false);
  const [filters, setFilters] = useState({}),
    [list, setList] = useState([]),
    [total, setTotal] = useState(0),
    [offset, setOffset] = useState(0),
    [detail, setDetail] = useState(null),
    [change, setChange] = useState({});
  const [simulation, setSimulation] = useState({
      country: "KZ",
      city: "",
      type: "retail",
    }),
    [route, setRoute] = useState(null),
    [audit, setAudit] = useState([]);
  const role = config?.actor?.role,
    admin = role === "admin";
  const loadConfig = useCallback(async () => {
    const data = await buyApi("config");
    setConfig(data);
    return data;
  }, []);
  const run = useCallback(async (action) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      return await action();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    run(loadConfig);
  }, [loadConfig, run]);
  const openRequest = useCallback(async (id) => {
    const data = await buyApi("request", { id });
    setDetail(data);
    setChange({
      status: data.request.status,
      outcome: data.request.outcome || "",
      recipient_id: data.request.assigned_recipient,
      note: "",
    });
    const url = new URL(location.href);
    url.searchParams.set("buy_request", id);
    history.replaceState({}, "", url);
  }, []);
  useEffect(() => {
    if (!config || !["requests", "demand", "audit"].includes(section)) return;
    let current = true;
    const timer = setTimeout(async () => {
      setBusy(true);
      setError("");
      try {
        const data = await buyApi(
          section,
          section === "requests" ? { ...filters, offset } : filters,
        );
        if (!current) return;
        if (section === "requests") {
          setList(data.requests);
          setTotal(data.total);
        } else if (section === "demand") setList(data.rows);
        else setAudit(data.audit);
      } catch (e) {
        if (current) setError(e.message);
      } finally {
        if (current) setBusy(false);
      }
    }, 200);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [section, config, filters, offset]);
  useEffect(() => {
    if (!config) return;
    const id = new URLSearchParams(location.search).get("buy_request");
    if (id) run(() => openRequest(id));
  }, [!!config, openRequest, run]);
  const available =
    role === "editor"
      ? ["points", "territories"]
      : role === "manager"
        ? ["requests"]
        : role === "supervisor"
          ? ["requests", "demand"]
          : Object.keys(sections);
  useEffect(() => {
    if (role && !available.includes(section)) setSection(available[0]);
  }, [role, section]);
  const countries = Object.fromEntries(
    (config?.territories || [])
      .filter((t) => t.kind === "country")
      .map((t) => [t.id, territoryName(t)]),
  );
  const territoryOptions = Object.fromEntries(
    (config?.territories || []).map((t) => [
      t.id,
      `${territoryName(t)} · ${t.country} (${t.kind})`,
    ]),
  );
  const recipients = Object.fromEntries(
    (config?.recipients || []).map((r) => [r.id, r.name]),
  );
  const update = (key, value) =>
    setEdit((current) => ({ ...current, [key]: value }));
  const updateData = (key, value) =>
    setEdit((current) => ({
      ...current,
      data: { ...current.data, [key]: value },
    }));
  const names = (key = "names") => (
    <div className="buy-admin-row">
      {["ru", "kz", "en"].map((lang) => (
        <Field
          key={lang}
          label={`${key === "public_label" ? "Публичное название" : "Название"} ${lang.toUpperCase()}`}
          value={edit?.[key]?.[lang] || ""}
          onChange={(e) =>
            update(key, { ...edit[key], [lang]: e.target.value })
          }
          maxLength={200}
          required={key === "names"}
        />
      ))}
    </div>
  );
  const create = () => {
    setPreview(false);
    if (section === "points")
      setEdit({
        territory_id: "",
        kind: "store",
        status: "draft",
        data: {
          name: "",
          address: "",
          hours: "",
          phone: "",
          functions: ["retail"],
          pickup: false,
        },
      });
    if (section === "territories")
      setEdit({
        id: "",
        kind: "city",
        parent_id: "",
        country: "KZ",
        names: { ru: "", kz: "", en: "" },
        aliases: [],
        active: true,
      });
    if (section === "recipients")
      setEdit({
        name: "",
        public_label: {},
        active: true,
        absent: false,
        substitute_id: "",
        channel: "cms",
        notification_address: "",
      });
    if (section === "rules")
      setEdit({
        type: "retail",
        territory_id: "",
        recipient_id: "",
        active: true,
      });
    if (section === "staff")
      setEdit({
        name: "",
        role: "manager",
        territories: [],
        recipient_id: "",
        active: true,
        password: "",
      });
  };
  const save = (event) => {
    event.preventDefault();
    run(async () => {
      const kind = {
        points: "point",
        territories: "territory",
        recipients: "recipient",
        rules: "rule",
        staff: "staff",
      }[section];
      const data = structuredClone(edit);
      if (kind === "point" && !admin) data.status = "draft";
      if (kind === "territory" && data.kind === "country") {
        data.country = data.id;
        data.parent_id = null;
      }
      if (kind === "point") {
        for (const key of ["lat", "lng"])
          if (data.data[key] === "" || data.data[key] == null)
            delete data.data[key];
          else data.data[key] = Number(data.data[key]);
      }
      const saved = await buyApi("save_" + kind, data);
      setEdit({ ...saved.item, password: "" });
      setNotice("Сохранено. Изменения справочника работают без выпуска сайта.");
      await loadConfig();
      reloadGeography();
      window.dispatchEvent(new Event("laute:buy-updated"));
    });
  };
  const filter = (key, value) => {
    setOffset(0);
    setFilters((current) => ({ ...current, [key]: value }));
  };
  const closeDetail = () => {
    setDetail(null);
    const url = new URL(location.href);
    url.searchParams.delete("buy_request");
    history.replaceState({}, "", url);
  };
  const exportCsv = () => {
    const url = URL.createObjectURL(
      new Blob([demandCsv(list)], { type: "text/csv;charset=utf-8" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "laute-demand.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const titleFor = (item) =>
    section === "points"
      ? item.data.name
      : section === "territories"
        ? `${territoryName(item)} · ${item.country}`
        : section === "rules"
          ? `${types[item.type]} · ${territoryOptions[item.territory_id] || "Международная очередь"}`
          : item.name;
  const listItems = config?.[section] || [];
  return (
    <div className={"buy-admin" + (standalone ? " buy-admin-standalone" : "")}>
      <header className="buy-admin-header">
        <div>
          <span className="buy-admin-eyebrow">LAUTE / Управление</span>
          <h1>Где купить</h1>
          <p>Публичные точки, маршруты и обращения</p>
        </div>
        {standalone && (
          <div className="buy-admin-buttons">
            <button onClick={() => navigateTo("home")}>На сайт</button>
            <button onClick={logoutAdminSession}>Выйти</button>
          </div>
        )}
      </header>
      <nav className="buy-admin-tabs" aria-label="Разделы Где купить">
        {available.map((key) => (
          <button
            key={key}
            aria-current={section === key ? "page" : undefined}
            onClick={() => {
              setSection(key);
              setEdit(null);
              setPreview(false);
              setError("");
              setList([]);
              closeDetail();
            }}
          >
            {sections[key]}
          </button>
        ))}
      </nav>
      {error && (
        <p className="buy-admin-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="buy-admin-notice" role="status">
          {notice}
        </p>
      )}
      {!config ? (
        <p role="status">
          {error ? "Не удалось загрузить раздел." : "Загрузка…"}{" "}
          <button onClick={() => run(loadConfig)}>Обновить</button>
        </p>
      ) : (
        <>
          {["points", "territories", "recipients", "rules", "staff"].includes(
            section,
          ) && (
            <>
              <div className="buy-admin-toolbar">
                <p>
                  {section === "points"
                    ? "Публичные поля отделены от внутренних получателей. Перед публикацией проверь фактические продажи и согласование контактов."
                    : section === "recipients"
                      ? "Внутренние адреса не публикуются. Канал «CMS» сохраняет заявки во входящих; внешние уведомления нужно настроить отдельно."
                      : section === "rules"
                        ? "Приоритет: город → область → страна → международная очередь. Отключённый или отсутствующий получатель пропускается."
                        : section === "staff"
                          ? "Вход сотрудников — по одному личному паролю. Права проверяются сервером при каждом действии."
                          : "Один справочник для шапки, магазинов, контактов и форм. Свободный город не создаёт публичную точку."}
                </p>
                {(admin || section === "points") && (
                  <button onClick={create} disabled={busy}>
                    Добавить
                  </button>
                )}
                <button disabled={busy} onClick={() => run(loadConfig)}>
                  Обновить
                </button>
              </div>
              <div className="buy-admin-workspace">
                <div className="buy-admin-records">
                  {listItems.map((item) => (
                    <button
                      className="buy-admin-record"
                      key={item.id}
                      onClick={() => {
                        setEdit(structuredClone(item));
                        setPreview(false);
                      }}
                    >
                      <strong>{titleFor(item)}</strong>
                      <small>
                        {section === "points"
                          ? `${pointKinds[item.kind]} · ${pointStatuses[item.status]}${JSON.stringify(item.data) !== JSON.stringify(item.published_data) && item.status === "published" ? " · Есть черновик" : ""}`
                          : section === "rules"
                            ? `${recipients[item.recipient_id]} · ${item.active ? "Активно" : "Отключено"}`
                            : section === "staff"
                              ? `${roles[item.role]} · ${item.active ? "Активен" : "Отключён"}`
                              : item.active === false
                                ? "Отключено"
                                : item.id}
                      </small>
                    </button>
                  ))}
                  {!listItems.length && <p>Записей пока нет.</p>}
                </div>
                {edit && (
                  <form className="buy-admin-editor" onSubmit={save}>
                    <div className="buy-admin-editor-title">
                      <h2>{edit.id ? "Редактирование" : "Новая запись"}</h2>
                      <button type="button" onClick={() => setEdit(null)}>
                        Закрыть
                      </button>
                    </div>
                    {section === "territories" && (
                      <>
                        <Field
                          label="Код территории"
                          value={edit.id}
                          disabled={!!edit.revision}
                          required
                          maxLength={80}
                          onChange={(e) => update("id", e.target.value)}
                        />
                        <Select
                          label="Тип"
                          value={edit.kind}
                          disabled={!!edit.revision}
                          onChange={(v) => update("kind", v)}
                          options={{
                            country: "Страна",
                            region: "Область",
                            city: "Город",
                          }}
                        />
                        {edit.kind !== "country" && (
                          <>
                            <Select
                              label="Страна"
                              value={edit.country}
                              disabled={!!edit.revision}
                              onChange={(v) => {
                                update("country", v);
                                update("parent_id", v);
                              }}
                              options={countries}
                            />
                            <Select
                              label="Родительская территория"
                              value={edit.parent_id}
                              required
                              onChange={(v) => update("parent_id", v)}
                              empty="Выбери территорию"
                              options={Object.fromEntries(
                                config.territories
                                  .filter(
                                    (t) =>
                                      t.country === edit.country &&
                                      (edit.kind === "region"
                                        ? t.kind === "country"
                                        : ["country", "region"].includes(
                                            t.kind,
                                          )),
                                  )
                                  .map((t) => [t.id, territoryName(t)]),
                              )}
                            />
                          </>
                        )}
                        {names()}
                        <Field
                          label="Варианты поиска (через запятую)"
                          value={edit.aliases?.join(", ") || ""}
                          onChange={(e) =>
                            update(
                              "aliases",
                              e.target.value.split(",").map((v) => v.trim()),
                            )
                          }
                        />
                        <Toggle
                          label="Активна"
                          value={edit.active}
                          onChange={(v) => update("active", v)}
                        />
                      </>
                    )}
                    {section === "points" && (
                      <>
                        <Select
                          label="Город"
                          value={edit.territory_id}
                          required
                          empty="Выбери город"
                          onChange={(v) => update("territory_id", v)}
                          options={Object.fromEntries(
                            config.territories
                              .filter((t) => t.kind === "city")
                              .map((t) => [
                                t.id,
                                `${territoryName(t)} · ${t.country}`,
                              ]),
                          )}
                        />
                        <Select
                          label="Фактический тип точки"
                          value={edit.kind}
                          onChange={(v) => {
                            update("kind", v);
                            updateData(
                              "functions",
                              v === "store" ? ["retail"] : [],
                            );
                          }}
                          options={pointKinds}
                        />
                        <Field
                          label="Публичное название"
                          value={edit.data.name || ""}
                          required
                          maxLength={250}
                          onChange={(e) => updateData("name", e.target.value)}
                        />
                        <div className="buy-admin-row">
                          {["ru", "kz", "en"].map((lang) => (
                            <Field
                              key={lang}
                              label={`Название ${lang.toUpperCase()} (необязательно)`}
                              value={edit.data.names?.[lang] || ""}
                              onChange={(e) =>
                                updateData("names", {
                                  ...edit.data.names,
                                  [lang]: e.target.value,
                                })
                              }
                            />
                          ))}
                        </div>
                        {["address", "hours", "phone", "email", "website"].map(
                          (key, index) => (
                            <Field
                              key={key}
                              label={
                                [
                                  "Публичный адрес",
                                  "Часы работы",
                                  "Публичный телефон",
                                  "Публичный email",
                                  "Публичный сайт (https://)",
                                ][index]
                              }
                              value={edit.data[key] || ""}
                              maxLength={500}
                              onChange={(e) => updateData(key, e.target.value)}
                            />
                          ),
                        )}
                        <div className="buy-admin-row">
                          {["lat", "lng"].map((key) => (
                            <Field
                              key={key}
                              label={key === "lat" ? "Широта" : "Долгота"}
                              type="number"
                              step="any"
                              value={edit.data[key] ?? ""}
                              onChange={(e) => updateData(key, e.target.value)}
                            />
                          ))}
                        </div>
                        <fieldset>
                          <legend>Фактические функции</legend>
                          {Object.entries(functions).map(([key, label]) => (
                            <Toggle
                              key={key}
                              label={label}
                              value={edit.data.functions?.includes(key)}
                              onChange={(checked) =>
                                updateData(
                                  "functions",
                                  checked
                                    ? [...(edit.data.functions || []), key]
                                    : (edit.data.functions || []).filter(
                                        (v) => v !== key,
                                      ),
                                )
                              }
                            />
                          ))}
                        </fieldset>
                        <Toggle
                          label="Самовывоз разрешён"
                          value={edit.data.pickup}
                          onChange={(v) => updateData("pickup", v)}
                        />
                        <Select
                          label="Состояние"
                          value={admin ? edit.status : "draft"}
                          onChange={(v) => update("status", v)}
                          options={
                            admin
                              ? pointStatuses
                              : { draft: "Черновик для согласования" }
                          }
                        />
                        <button
                          type="button"
                          onClick={() => setPreview(!preview)}
                        >
                          Предпросмотр публичных полей
                        </button>
                        {preview && (
                          <article className="buy-admin-preview">
                            <span>{pointKinds[edit.kind]}</span>
                            <h3>{edit.data.name}</h3>
                            <p>{edit.data.address}</p>
                            <p>{edit.data.hours}</p>
                            <p>{edit.data.phone}</p>
                            <p>{edit.data.email}</p>
                            <p>{edit.data.website}</p>
                            <p>
                              {edit.data.pickup
                                ? "Самовывоз по согласованию"
                                : ""}
                            </p>
                          </article>
                        )}
                      </>
                    )}
                    {section === "recipients" && (
                      <>
                        <Field
                          label="Внутреннее имя / название очереди"
                          required
                          value={edit.name}
                          onChange={(e) => update("name", e.target.value)}
                        />
                        {names("public_label")}
                        <Select
                          label="Канал уведомления"
                          value={edit.channel}
                          onChange={(v) => update("channel", v)}
                          options={{
                            cms: "CMS — входящие",
                            email: "Email (серверный провайдер)",
                            webhook: "HTTPS webhook",
                          }}
                        />
                        {edit.channel !== "cms" && (
                          <Field
                            label="Внутренний адрес доставки уведомлений"
                            required
                            value={edit.notification_address}
                            onChange={(e) =>
                              update("notification_address", e.target.value)
                            }
                          />
                        )}
                        <Select
                          label="Замена на время отсутствия"
                          value={edit.substitute_id}
                          empty="Без замены — следующий уровень"
                          onChange={(v) => update("substitute_id", v)}
                          options={Object.fromEntries(
                            config.recipients
                              .filter((r) => r.id !== edit.id)
                              .map((r) => [r.id, r.name]),
                          )}
                        />
                        <Toggle
                          label="Активен"
                          value={edit.active}
                          onChange={(v) => update("active", v)}
                        />
                        <Toggle
                          label="Временно отсутствует"
                          value={edit.absent}
                          onChange={(v) => update("absent", v)}
                        />
                      </>
                    )}
                    {section === "rules" && (
                      <>
                        <Select
                          label="Тип обращения"
                          value={edit.type}
                          options={types}
                          onChange={(v) => update("type", v)}
                        />
                        <Select
                          label="Территория"
                          value={edit.territory_id}
                          empty="Международная очередь"
                          options={territoryOptions}
                          onChange={(v) => update("territory_id", v)}
                        />
                        <Select
                          label="Ответственный / очередь"
                          value={edit.recipient_id}
                          required
                          empty="Выбери получателя"
                          options={recipients}
                          onChange={(v) => update("recipient_id", v)}
                        />
                        <Toggle
                          label="Правило активно"
                          value={edit.active}
                          onChange={(v) => update("active", v)}
                        />
                      </>
                    )}
                    {section === "staff" && (
                      <>
                        <Field
                          label="Имя для истории изменений"
                          required
                          value={edit.name}
                          onChange={(e) => update("name", e.target.value)}
                        />
                        <Select
                          label="Роль"
                          value={edit.role}
                          options={roles}
                          onChange={(v) => update("role", v)}
                        />
                        <Field label="Территории доступа">
                          <select
                            multiple
                            value={edit.territories}
                            onChange={(e) =>
                              update(
                                "territories",
                                Array.from(
                                  e.target.selectedOptions,
                                  (o) => o.value,
                                ),
                              )
                            }
                          >
                            {Object.entries(territoryOptions).map(
                              ([id, name]) => (
                                <option key={id} value={id}>
                                  {name}
                                </option>
                              ),
                            )}
                          </select>
                        </Field>
                        <Select
                          label="Получатель назначенных заявок"
                          value={edit.recipient_id}
                          empty="Не назначен"
                          options={recipients}
                          onChange={(v) => update("recipient_id", v)}
                        />
                        <Field
                          label={
                            edit.id
                              ? "Новый пароль (пусто — сохранить текущий)"
                              : "Личный пароль (16–72 символа)"
                          }
                          type="password"
                          autoComplete="new-password"
                          minLength={16}
                          maxLength={72}
                          required={!edit.id}
                          value={edit.password || ""}
                          onChange={(e) => update("password", e.target.value)}
                        />
                        <Toggle
                          label="Доступ активен"
                          value={edit.active}
                          onChange={(v) => update("active", v)}
                        />
                      </>
                    )}
                    {(admin || section === "points") && (
                      <button
                        className="buy-admin-primary"
                        disabled={busy}
                        onClick={() => {
                          if (section === "points" && !admin)
                            update("status", "draft");
                        }}
                      >
                        {busy ? "Сохраняем…" : "Сохранить"}
                      </button>
                    )}
                  </form>
                )}
              </div>
              {section === "rules" && (
                <form
                  className="buy-admin-simulator"
                  onSubmit={(e) => {
                    e.preventDefault();
                    run(async () =>
                      setRoute((await buyApi("simulate", simulation)).route),
                    );
                  }}
                >
                  <h2>Тестовый подбор</h2>
                  <div className="buy-admin-row">
                    <Select
                      label="Страна"
                      value={simulation.country}
                      options={countries}
                      onChange={(v) =>
                        setSimulation({ ...simulation, country: v })
                      }
                    />
                    <Field
                      label="Город (любой)"
                      required
                      value={simulation.city}
                      onChange={(e) =>
                        setSimulation({ ...simulation, city: e.target.value })
                      }
                    />
                    <Select
                      label="Тип"
                      value={simulation.type}
                      options={types}
                      onChange={(v) =>
                        setSimulation({ ...simulation, type: v })
                      }
                    />
                  </div>
                  <button disabled={busy}>Проверить назначение</button>
                  {route && (
                    <p role="status">
                      Получатель: <strong>{route.recipient_name}</strong>
                      <br />
                      Уровень: {territoryOptions[route.level] ||
                        route.level}.{" "}
                      {route.original_recipient !== route.recipient_id
                        ? "Назначена замена."
                        : ""}{" "}
                      {route.city_id
                        ? "Город распознан."
                        : "Город не распознан — использован резерв страны или международная очередь."}
                    </p>
                  )}
                </form>
              )}
            </>
          )}
          {["requests", "demand"].includes(section) && (
            <>
              <form
                className="buy-admin-filters"
                onSubmit={(e) => e.preventDefault()}
              >
                <Select
                  label="Страна"
                  value={filters.country}
                  empty="Все"
                  options={countries}
                  onChange={(v) => filter("country", v)}
                />
                <Field
                  label="Город"
                  value={filters.city || ""}
                  onChange={(e) => filter("city", e.target.value)}
                />
                <Select
                  label="Тип"
                  value={filters.type}
                  empty="Все"
                  options={types}
                  onChange={(v) => filter("type", v)}
                />
                <Field
                  label="Артикул"
                  value={filters.sku || ""}
                  onChange={(e) => filter("sku", e.target.value)}
                />
                <Field
                  label="С даты"
                  type="date"
                  value={filters.from || ""}
                  onChange={(e) => filter("from", e.target.value)}
                />
                <Field
                  label="По дату"
                  type="date"
                  value={filters.to || ""}
                  onChange={(e) => filter("to", e.target.value)}
                />
                <Select
                  label="Ответственный"
                  value={filters.recipient_id}
                  empty="Все доступные"
                  options={recipients}
                  onChange={(v) => filter("recipient_id", v)}
                />
                <Select
                  label="Статус"
                  value={filters.status}
                  empty="Все"
                  options={statuses}
                  onChange={(v) => filter("status", v)}
                />
                <Toggle
                  label="Нет магазина на момент обращения"
                  value={filters.no_store}
                  onChange={(v) => filter("no_store", v)}
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => run(loadConfig)}
                >
                  Обновить
                </button>
              </form>
              {section === "demand" ? (
                <>
                  <div className="buy-admin-toolbar">
                    <p>Агрегаты без телефонов, email и комментариев.</p>
                    <button onClick={exportCsv} disabled={busy}>
                      Выгрузить CSV
                    </button>
                  </div>
                  <div className="buy-admin-table">
                    <table>
                      <thead>
                        <tr>
                          <th>Страна</th>
                          <th>Город</th>
                          <th>Модель</th>
                          <th>Тип</th>
                          <th>Без магазина</th>
                          <th>Количество</th>
                        </tr>
                      </thead>
                      <tbody>
                        {list.map((r, i) => (
                          <tr key={i}>
                            <td>{countries[r.country] || r.country}</td>
                            <td>{r.city}</td>
                            <td>{r.sku || "—"}</td>
                            <td>{types[r.type]}</td>
                            <td>{r.no_store ? "Да" : "Нет"}</td>
                            <td>{r.count}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : (
                <>
                  <p>
                    Найдено: {total}. Показаны {offset + 1}–
                    {Math.min(offset + 100, total)}.
                  </p>
                  <div className="buy-admin-table">
                    <table>
                      <thead>
                        <tr>
                          <th>Номер / дата</th>
                          <th>География</th>
                          <th>Тип / модель</th>
                          <th>Ответственный</th>
                          <th>Статус</th>
                        </tr>
                      </thead>
                      <tbody>
                        {list.map((r) => (
                          <tr key={r.id}>
                            <td>
                              <button
                                onClick={() => run(() => openRequest(r.id))}
                              >
                                {r.number}
                              </button>
                              <small>{date(r.created_at)}</small>
                            </td>
                            <td>
                              {countries[r.country] || r.country}
                              <br />
                              {r.city}
                            </td>
                            <td>
                              {types[r.type]}
                              <br />
                              {r.sku}
                            </td>
                            <td>
                              {recipients[r.assigned_recipient] ||
                                r.snapshot.recipient_name}
                            </td>
                            <td>{statuses[r.status]}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="buy-admin-buttons">
                    <button
                      disabled={offset === 0 || busy}
                      onClick={() => setOffset((v) => Math.max(0, v - 100))}
                    >
                      Назад
                    </button>
                    <button
                      disabled={offset + 100 >= total || busy}
                      onClick={() => setOffset((v) => v + 100)}
                    >
                      Далее
                    </button>
                  </div>
                  {detail && (
                    <section className="buy-admin-detail">
                      <div className="buy-admin-editor-title">
                        <h2>Обращение {detail.request.number}</h2>
                        <button onClick={closeDetail}>Закрыть карточку</button>
                      </div>
                      <p>
                        {detail.request.city} ·{" "}
                        {countries[detail.request.country]} ·{" "}
                        {types[detail.request.type]} ·{" "}
                        {date(detail.request.created_at)}
                      </p>
                      <p>
                        <strong>
                          {detail.request.channel === "phone"
                            ? "Телефон"
                            : "Email"}
                          :
                        </strong>{" "}
                        {detail.request.contact}
                      </p>
                      <p>Компания: {detail.request.company || "—"}</p>
                      <p>
                        Артикул: {detail.request.sku || "—"} ·{" "}
                        {detail.request.model}
                      </p>
                      {detail.request.product_url && (
                        <a
                          href={detail.request.product_url}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Товар
                        </a>
                      )}
                      <p className="buy-admin-pre">{detail.request.comment}</p>
                      <p>
                        На момент обращения:{" "}
                        {detail.request.snapshot.has_store
                          ? "есть магазин"
                          : "нет магазина"}
                        . Исходное назначение:{" "}
                        {detail.request.snapshot.recipient_name}. Язык:{" "}
                        {detail.request.language}. Источник:{" "}
                        {detail.request.source}.
                      </p>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          run(async () => {
                            await buyApi("update_request", {
                              id: detail.request.id,
                              revision: detail.request.revision,
                              ...change,
                            });
                            await openRequest(detail.request.id);
                            await loadConfig();
                            setNotice("Обращение обновлено");
                          });
                        }}
                      >
                        <div className="buy-admin-row">
                          <Select
                            label="Статус"
                            value={change.status}
                            options={statuses}
                            onChange={(v) =>
                              setChange({ ...change, status: v })
                            }
                          />
                          {change.status === "closed" && (
                            <Select
                              label="Итог"
                              value={change.outcome}
                              required
                              empty="Выбери итог"
                              options={outcomes}
                              onChange={(v) =>
                                setChange({ ...change, outcome: v })
                              }
                            />
                          )}
                          {["admin", "supervisor"].includes(role) && (
                            <Select
                              label="Ответственный"
                              value={change.recipient_id}
                              options={recipients}
                              onChange={(v) =>
                                setChange({ ...change, recipient_id: v })
                              }
                            />
                          )}
                        </div>
                        <Field label="Внутренний комментарий">
                          <textarea
                            value={change.note}
                            maxLength={3000}
                            rows={3}
                            onChange={(e) =>
                              setChange({ ...change, note: e.target.value })
                            }
                          />
                        </Field>
                        <button disabled={busy} className="buy-admin-primary">
                          Сохранить изменения
                        </button>
                      </form>
                      <h3>Уведомления</h3>
                      {detail.notifications.map((n) => (
                        <div key={n.id} className="buy-admin-event">
                          <strong>
                            {
                              {
                                pending: "Ожидает отправки",
                                sending: "Отправляется",
                                delivered: "Принято сервисом доставки",
                                failed: "Ошибка — попытки исчерпаны",
                                cms: "Доступно во входящих CMS",
                              }[n.state]
                            }
                          </strong>{" "}
                          · Попыток: {n.attempts}
                          {n.error && <p role="alert">{n.error}</p>}
                        </div>
                      ))}
                      {admin &&
                        detail.notifications.some(
                          (n) => n.state === "failed",
                        ) && (
                          <button
                            disabled={busy}
                            onClick={() =>
                              run(async () => {
                                await buyApi("retry_notification", {
                                  id: detail.request.id,
                                });
                                await openRequest(detail.request.id);
                              })
                            }
                          >
                            Повторить уведомление
                          </button>
                        )}
                      <h3>История</h3>
                      {detail.events.map((e) => (
                        <div className="buy-admin-event" key={e.id}>
                          <strong>
                            {e.kind === "created"
                              ? "Создано"
                              : e.kind === "updated"
                                ? "Изменено"
                                : e.kind === "notification_retry"
                                  ? "Повтор уведомления"
                                  : e.kind}
                          </strong>{" "}
                          · {e.actor} · {date(e.created_at)}
                          {e.data.status && (
                            <p>
                              {statuses[e.data.status]} ·{" "}
                              {outcomes[e.data.outcome]} ·{" "}
                              {recipients[e.data.recipient_id]}
                            </p>
                          )}
                          {e.data.note && (
                            <p className="buy-admin-pre">{e.data.note}</p>
                          )}
                        </div>
                      ))}
                    </section>
                  )}
                </>
              )}
            </>
          )}
          {section === "audit" && (
            <div className="buy-admin-records">
              {audit.map((log) => (
                <details className="buy-admin-event" key={log.id}>
                  <summary>
                    {date(log.created_at)} · {log.actor} · {log.entity} ·{" "}
                    {log.after_data?.name ||
                      log.after_data?.data?.name ||
                      log.entity_id}
                  </summary>
                  <div className="buy-admin-audit-diff">
                    <div>
                      <h3>До</h3>
                      <pre>{JSON.stringify(log.before_data, null, 2)}</pre>
                    </div>
                    <div>
                      <h3>После</h3>
                      <pre>{JSON.stringify(log.after_data, null, 2)}</pre>
                    </div>
                  </div>
                </details>
              ))}
            </div>
          )}
          {standalone && (
            <details className="buy-admin-password">
              <summary>Сменить личный пароль</summary>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  const data = Object.fromEntries(new FormData(form));
                  run(async () => {
                    await buyApi("password", data);
                    form.reset();
                    setNotice("Пароль изменён");
                  });
                }}
              >
                <Field
                  label="Текущий пароль"
                  name="old_password"
                  type="password"
                  required
                  autoComplete="current-password"
                />
                <Field
                  label="Новый пароль"
                  name="password"
                  type="password"
                  required
                  minLength={16}
                  maxLength={72}
                  autoComplete="new-password"
                />
                <button disabled={busy}>Сменить пароль</button>
              </form>
            </details>
          )}
        </>
      )}
    </div>
  );
}
