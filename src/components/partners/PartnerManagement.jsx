import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  UserPlus,
  BriefcaseBusiness,
  RefreshCw,
  Pencil,
  KeyRound,
  Trash2,
  LockKeyhole,
  LockKeyholeOpen,
} from "lucide-react";
import { portal } from "../../services/partnerApi";
import { useApp } from "../../context/AppContext";
import { DiscountPreview } from "./DiscountPreview";
import { PartnerOrders } from "./PartnerOrders";
import "../../styles/partners.css";

const emptyAccount = (role = "partner", managerId = "") => ({
  login: "",
  role,
  active: true,
  managerId,
  maxDiscount: 30,
  discountPolicy: "reject",
  discounts: [],
  profile: {
    name: "",
    country: "",
    organizationForm: "",
    taxId: "",
    registrationId: "",
    bankDetails: "",
    contactName: "",
    email: "",
    phone: "",
  },
});
const taxLabel = (country) =>
  ({
    RU: "ИНН",
    KZ: "БИН / ИИН",
    CN: "USCC / налоговый номер",
    AE: "TRN / налоговый номер",
    US: "EIN / налоговый номер",
  })[country] || "Налоговый номер страны";

const discountLabels = {
  category: "Категория",
  brand: "Бренд",
  article: "Товар",
};

function ContactFields({ manager, children }) {
  if (manager) return children;
  return (
    <details className="portal-form-details">
      <summary>Контакты и реквизиты</summary>
      {children}
    </details>
  );
}

export function PartnerManagement({ admin = false }) {
  const { partnerAccount } = useApp();
  const [view, setView] = useState("accounts");
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const panel = useRef(null);
  const [accounts, setAccounts] = useState([]),
    [orders, setOrders] = useState([]);
  const [form, setForm] = useState(null),
    [credentials, setCredentials] = useState(null);
  const [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [search, setSearch] = useState("");
  const [discountProducts, setDiscountProducts] = useState(null);
  const [discountError, setDiscountError] = useState("");
  const loadDiscountProducts = async () => {
    setDiscountError("");
    try {
      const result = await portal("discount_options", {}, admin);
      setDiscountProducts(result.products);
    } catch (error) {
      setDiscountError(error.message);
    }
  };
  const reload = useCallback(async () => {
    setError("");
    setLoading(true);
    try {
      if (view === "orders")
        setOrders((await portal("orders", {}, admin)).orders);
      else setAccounts((await portal("accounts", {}, admin)).accounts);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [admin, view]);
  useEffect(() => {
    reload();
  }, [reload]);
  useEffect(() => {
    if (form || error || credentials || notice)
      panel.current?.scrollIntoView?.({ block: "start" });
  }, [Boolean(form), error, credentials, notice]);
  const patch = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  const profile = (key, value) =>
    setForm((f) => ({ ...f, profile: { ...f.profile, [key]: value } }));
  const run = async (operation) => {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await operation();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const showCredentials = (result) => {
    if (result.temporaryPassword)
      setCredentials({
        role: result.account.role,
        name: result.account.profile.name,
        login: result.account.login,
        password: result.temporaryPassword,
      });
  };
  const save = (e) => {
    e.preventDefault();
    run(async () => {
      const result = await portal("save_account", form, admin);
      showCredentials(result);
      setForm(null);
      setSearch("");
      setFilter("all");
      setNotice(
        form.id
          ? "Изменения сохранены"
          : form.role === "manager"
            ? "Менеджер добавлен"
            : "Клиент добавлен",
      );
      await reload();
    });
  };
  const reset = (account) =>
    run(async () => {
      if (
        !window.confirm(
          `Сбросить пароль «${account.profile.name}»? Текущие сессии будут закрыты.`,
        )
      )
        return;
      showCredentials(
        await portal("reset_password", { id: account.id }, admin),
      );
      setNotice("Временный пароль создан");
      await reload();
    });
  const openForm = (account) => {
    setError("");
    setNotice("");
    setCredentials(null);
    setForm(account);
  };
  const changeAccess = (account, remove = false) => {
    if (remove && account.role === "manager") {
      const clients = accounts.filter((a) => a.managerId === account.id);
      if (clients.length) {
        setFilter("partner");
        setSearch(account.login);
        setError(
          "Сначала смени менеджера у этих клиентов. Открой «Изменить», выбери менеджера и сохрани.",
        );
        return;
      }
    }
    const action = remove
      ? "Удалить кабинет"
      : account.active
        ? "Отключить доступ"
        : "Включить доступ";
    const details = remove
      ? "Восстановить кабинет нельзя. Заказы с именем клиента останутся у администратора."
      : account.active && account.role === "manager"
        ? "Клиенты этого менеджера не смогут отправлять заказы до включения доступа или смены менеджера."
        : account.active
          ? "Текущие сеансы завершатся. Доступ можно вернуть."
          : "Вход снова будет доступен.";
    if (
      !window.confirm(
        `${action} «${account.profile.name}» (${account.login})?\n${details}`,
      )
    )
      return;
    run(async () => {
      setCredentials(null);
      if (remove) {
        await portal(
          "delete_account",
          { id: account.id, revision: account.revision },
          admin,
        );
      } else if (admin) {
        await portal(
          "set_access",
          {
            id: account.id,
            revision: account.revision,
            active: !account.active,
          },
          true,
        );
      } else {
        await portal(
          "save_account",
          { ...account, active: !account.active },
          admin,
        );
      }
      setNotice(
        remove
          ? "Кабинет удалён"
          : account.active
            ? "Доступ отключён"
            : "Доступ включён",
      );
      await reload();
    });
  };
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const visible = accounts.filter(
    (a) =>
      (filter === "all" ||
        filter === a.role ||
        (filter === "inactive" && !a.active)) &&
      [
        a.profile.name,
        a.login,
        byId.get(a.managerId)?.login,
        byId.get(a.managerId)?.profile.name,
      ]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  const accessText = credentials
    ? `LAUTE\n${new URL(`${import.meta.env.BASE_URL}account`, window.location.origin).href}\nЛогин: ${credentials.login}\nВременный пароль: ${credentials.password}\nПри первом входе задай свой пароль.`
    : "";
  const managers = accounts.filter((a) => a.role === "manager" && a.active);
  const limit = admin
    ? (managers.find((a) => a.id === form?.managerId)?.maxDiscount ?? 99)
    : (partnerAccount?.maxDiscount ?? 0);
  const laute = discountProducts?.find(p => p.brand?.toUpperCase() === "LAUTE");
  const hasLaute = form?.discounts.some(d => d.kind === "brand" && d.key.toUpperCase() === "LAUTE");
  const discountChoices = (kind, current) => {
    const choices = new Map();
    for (const product of discountProducts || []) {
      const key = product[kind];
      if (key)
        choices.set(key, kind === "article" ? `${key} — ${product.name}` : key);
    }
    if (current && !choices.has(current)) choices.set(current, current);
    return [...choices].sort((a, b) => a[0].localeCompare(b[0], "ru"));
  };
  return (
    <div className="partner-workspace account-admin" ref={panel}>
      {!form && (
        <div className="portal-heading">
          <div>
            <h1>Кабинеты и заказы</h1>
            {admin && view === "accounts" && (
              <p>
                Менеджер получает заказы своих клиентов. Чтобы назначить его
                действующему клиенту, нажми «Изменить» рядом с клиентом и выбери
                менеджера.
              </p>
            )}
          </div>
          {view === "accounts" && (
            <div className="portal-actions account-create">
              {admin && (
                <button
                  className="btn btn-primary"
                  disabled={busy || loading}
                  onClick={() => openForm(emptyAccount("manager"))}
                >
                  <BriefcaseBusiness size={18} /> Добавить менеджера
                </button>
              )}
              <button
                className={admin ? "btn btn-outline" : "btn btn-primary"}
                disabled={busy || loading}
                onClick={() => openForm(emptyAccount())}
              >
                <UserPlus size={18} /> Добавить клиента
              </button>
            </div>
          )}
        </div>
      )}
      {!form && (
        <div className="account-tabs">
          {[
            ["accounts", "Кабинеты"],
            ["orders", "Заказы"],
          ].map(([key, title]) => (
            <button
              type="button"
              key={key}
              aria-pressed={view === key}
              disabled={busy || loading}
              onClick={() => {
                if (view !== key) {
                  openForm(null);
                  setView(key);
                } else reload();
              }}
            >
              {title}
            </button>
          ))}
        </div>
      )}
      {error && (
        <p role="alert" className="portal-error">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {credentials && (
        <section className="portal-section">
          <h2>Данные для входа · {credentials.name}</h2>
          <p>
            Передай ссылку, логин и временный пароль{" "}
            {credentials.role === "manager" ? "менеджеру" : "клиенту"}. Пароль
            показывается только один раз.
          </p>
          <pre className="portal-credentials">{accessText}</pre>
          <div className="portal-actions">
            <button
              className="btn btn-primary btn-sm"
              onClick={() =>
                run(async () => {
                  try {
                    await navigator.clipboard.writeText(accessText);
                  } catch {
                    throw new Error(
                      "Браузер запретил копирование. Выдели и скопируй текст с доступами вручную.",
                    );
                  }
                  setNotice("Доступы скопированы");
                })
              }
            >
              Копировать доступы
            </button>
            <button
              className="btn btn-outline btn-sm"
              onClick={() => setCredentials(null)}
            >
              Скрыть
            </button>
          </div>
        </section>
      )}
      {form && (
        <form
          key={form.id || "new"}
          className="portal-section portal-form"
          onSubmit={save}
          onInvalidCapture={(event) => {
            const details = event.target.closest("details");
            if (details) details.open = true;
          }}
        >
          <div className="portal-heading">
            <h2>
              {form.role === "manager"
                ? form.id
                  ? "Изменить данные менеджера"
                  : "Новый менеджер"
                : form.id
                  ? "Изменить данные клиента"
                  : "Новый клиент"}
            </h2>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={busy}
              onClick={() => openForm(null)}
            >
              Отмена
            </button>
          </div>
          <fieldset disabled={busy}>
            {!form.id && (
              <p>
                {form.role === "manager"
                  ? "Заполни имя, логин, почту и телефон. После сохранения появится временный пароль для менеджера."
                  : "Укажи имя и логин. Клиент увидит свои цены сразу, а отправлять заказы сможет после назначения менеджера."}
              </p>
            )}
            <div className="portal-grid">
              <label>
                {form.role === "manager"
                  ? "Имя менеджера"
                  : "Имя или название компании"}
                <input
                  required
                  maxLength={200}
                  placeholder={
                    form.role === "manager"
                      ? "Анна Петрова"
                      : "Название компании"
                  }
                  value={form.profile.name || ""}
                  onChange={(e) => profile("name", e.target.value)}
                />
              </label>
              <label>
                Логин
                <input
                  required
                  pattern="[a-zA-Z0-9@._+\-]{3,100}"
                  autoComplete="off"
                  placeholder={
                    form.role === "manager" ? "anna.petrova" : "client01"
                  }
                  value={form.login}
                  onChange={(e) => patch("login", e.target.value.trim())}
                />
                <small>3–100 символов, латиница, цифры или @ . _ + -</small>
              </label>
              {admin && form.role === "partner" && (
                <label>
                  Менеджер
                  <select
                    value={form.managerId || ""}
                    onChange={(e) => patch("managerId", e.target.value)}
                  >
                    <option value="">Назначить позже</option>
                    {form.managerId &&
                      !managers.some((m) => m.id === form.managerId) && (
                        <option value={form.managerId} disabled>
                          Менеджер неактивен
                        </option>
                      )}
                    {managers.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.profile.name} · {m.login}
                      </option>
                    ))}
                  </select>
                  <small>
                    {!managers.length
                      ? "Активных менеджеров пока нет. Сохрани клиента и нажми «Добавить менеджера»."
                      : "Этот менеджер будет получать заказы клиента."}
                  </small>
                </label>
              )}
            </div>
            <ContactFields manager={form.role === "manager"}>
              <div className="portal-grid">
                <label>
                  Email
                  <input
                    type="email"
                    required={form.role === "manager"}
                    maxLength={200}
                    value={form.profile.email || ""}
                    onChange={(e) => profile("email", e.target.value)}
                  />
                </label>
                <label>
                  Телефон
                  <input
                    type="tel"
                    required={form.role === "manager"}
                    maxLength={60}
                    value={form.profile.phone || ""}
                    onChange={(e) => profile("phone", e.target.value)}
                  />
                </label>
                {form.role === "partner" && (
                  <>
                    <label>
                      Страна
                      <input
                        required={Boolean(form.profile.taxId?.trim())}
                        pattern="[A-Za-z]{2}"
                        maxLength={2}
                        list="portal-countries"
                        value={form.profile.country || ""}
                        onChange={(e) =>
                          profile("country", e.target.value.toUpperCase())
                        }
                        placeholder="RU, KZ, CN, AE, US"
                      />
                      <datalist id="portal-countries">
                        {["RU", "KZ", "CN", "AE", "US"].map((c) => (
                          <option key={c} value={c} />
                        ))}
                      </datalist>
                    </label>
                    <label>
                      Форма организации
                      <input
                        maxLength={100}
                        placeholder="ООО / ИП / ТОО / LLC"
                        value={form.profile.organizationForm || ""}
                        onChange={(e) =>
                          profile("organizationForm", e.target.value)
                        }
                      />
                    </label>
                    <label>
                      {taxLabel(form.profile.country)}
                      <input
                        maxLength={100}
                        value={form.profile.taxId || ""}
                        onChange={(e) => profile("taxId", e.target.value)}
                      />
                    </label>
                    <label>
                      Регистрационный номер
                      <input
                        maxLength={200}
                        value={form.profile.registrationId || ""}
                        onChange={(e) =>
                          profile("registrationId", e.target.value)
                        }
                      />
                    </label>
                    <label>
                      Контактное лицо
                      <input
                        maxLength={200}
                        value={form.profile.contactName || ""}
                        onChange={(e) => profile("contactName", e.target.value)}
                      />
                    </label>
                    <label className="portal-wide">
                      Банковские реквизиты страны · необязательно
                      <textarea
                        maxLength={2000}
                        value={form.profile.bankDetails || ""}
                        placeholder="Банк, счёт / IBAN, BIC / SWIFT"
                        onChange={(e) => profile("bankDetails", e.target.value)}
                      />
                    </label>
                  </>
                )}
                {admin && form.role === "manager" && (
                  <label>
                    Максимальная скидка, %
                    <input
                      type="number"
                      min="0"
                      max="99"
                      step="0.01"
                      required
                      value={form.maxDiscount}
                      onChange={(e) =>
                        patch(
                          "maxDiscount",
                          e.target.value === "" ? "" : Number(e.target.value),
                        )
                      }
                    />
                    <small>
                      Менеджер не сможет дать клиенту скидку выше этого
                      значения.
                    </small>
                  </label>
                )}
              </div>
            </ContactFields>
            {form.role === "partner" && (
              <details
                className="portal-form-details portal-discounts"
                onToggle={(event) => {
                  if (
                    event.currentTarget.open &&
                    discountProducts === null &&
                    !discountError
                  ) {
                    loadDiscountProducts();
                  }
                }}
              >
                <summary>
                  Скидки
                  {form.discounts.length ? ` (${form.discounts.length})` : ""} ·
                  лимит {limit}%
                </summary>
                {discountError ? (
                  <div role="alert">
                    <p>{discountError}</p>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={loadDiscountProducts}
                    >
                      Повторить загрузку
                    </button>
                  </div>
                ) : discountProducts === null ? (
                  <p role="status">Загружаем товары…</p>
                ) : !discountProducts.length ? (
                  <p>Сначала добавь активные товары в каталог.</p>
                ) : null}
                {laute && !hasLaute && (
                  <button type="button" className="discount-quick"
                    onClick={() => patch("discounts", [
                      ...form.discounts, { kind: "brand", key: laute.brand, percent: "" },
                    ])}>
                    + Скидка на всю продукцию LAUTE
                  </button>
                )}
                {form.discounts.map((d, index) => (
                  <div className="portal-discount-row" key={index}>
                    <select
                      aria-label="Тип скидки"
                      value={d.kind}
                      onChange={(e) =>
                        patch(
                          "discounts",
                          form.discounts.map((x, i) =>
                            i === index
                              ? { ...x, kind: e.target.value, key: "" }
                              : x,
                          ),
                        )
                      }
                    >
                      <option value="category">Категория</option>
                      <option value="brand">Бренд</option>
                      <option value="article">Отдельный товар</option>
                    </select>
                    <select
                      required
                      aria-label={discountLabels[d.kind]}
                      value={d.key}
                      onChange={(e) =>
                        patch(
                          "discounts",
                          form.discounts.map((x, i) =>
                            i === index ? { ...x, key: e.target.value } : x,
                          ),
                        )
                      }
                    >
                      <option value="">Выбрать</option>
                      {discountChoices(d.kind, d.key).map(([key, label]) => (
                        <option key={key} value={key}>
                          {d.kind === "brand" ? "Вся продукция " + label : label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      aria-label="Скидка в процентах"
                      required
                      min="0"
                      max={limit}
                      step="0.01"
                      value={d.percent}
                      onChange={(e) =>
                        patch(
                          "discounts",
                          form.discounts.map((x, i) =>
                            i === index
                              ? {
                                  ...x,
                                  percent:
                                    e.target.value === ""
                                      ? ""
                                      : Number(e.target.value),
                                }
                              : x,
                          ),
                        )
                      }
                    />
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() =>
                        patch(
                          "discounts",
                          form.discounts.filter((_, i) => i !== index),
                        )
                      }
                    >
                      Убрать
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  disabled={!discountProducts?.length}
                  onClick={() =>
                    patch("discounts", [
                      ...form.discounts,
                      { kind: "article", key: "", percent: "" },
                    ])
                  }
                >
                  Добавить скидку
                </button>
                {form.discounts.some((d) => d.kind === "brand") &&
                  form.discounts.some((d) => d.kind === "category") && (
                    <label>
                      Если совпали бренд и категория
                      <select
                        value={form.discountPolicy}
                        onChange={(e) =>
                          patch("discountPolicy", e.target.value)
                        }
                      >
                        <option value="reject">Запретить пересечение</option>
                        <option value="brand">Применить скидку бренда</option>
                        <option value="category">
                          Применить скидку категории
                        </option>
                        <option value="best">Применить большую скидку</option>
                      </select>
                    </label>
                  )}
                {form.discounts.length > 0 && (
                  <small>Скидка на отдельный товар имеет приоритет.</small>
                )}
                {discountProducts?.length > 0 && form.discounts.length > 0 && (
                  <DiscountPreview products={discountProducts} form={form} limit={limit} />
                )}
              </details>
            )}
            {form.id && (
              <label className="portal-checkbox">
                <input
                  type="checkbox"
                  checked={form.active}
                  onChange={(e) => patch("active", e.target.checked)}
                />
                Доступ активен
              </label>
            )}
            <button className="btn btn-primary" type="submit">
              {busy
                ? "Сохранение…"
                : form.id
                  ? "Сохранить"
                  : form.role === "manager"
                    ? "Сохранить менеджера"
                    : "Сохранить клиента"}
            </button>
          </fieldset>
        </form>
      )}
      {loading && <p role="status">Загрузка…</p>}
      {!form && view === "accounts" && (
        <section className="portal-section">
          <div className="account-tools">
            <input
              type="search"
              aria-label="Поиск кабинета"
              placeholder="Имя, логин или менеджер"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <select
              aria-label="Фильтр кабинетов"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
            >
              <option value="all">Все кабинеты ({accounts.length})</option>
              <option value="partner">Клиенты</option>
              {admin && <option value="manager">Менеджеры</option>}
              <option value="inactive">Отключённые</option>
            </select>
            <button
              className="btn btn-outline btn-sm"
              onClick={reload}
              disabled={busy || loading}
            >
              <RefreshCw size={16} /> Обновить
            </button>
          </div>
          {!loading && !error && !visible.length && (
            <p>
              {accounts.length
                ? "По этим условиям кабинетов нет."
                : admin
                  ? "Начни с кнопки «Добавить менеджера». Затем добавь клиента."
                  : "Нажми «Добавить клиента», чтобы создать первый кабинет."}
            </p>
          )}
          <div className="portal-account-list">
            {visible.map((account) => {
              const manager = byId.get(account.managerId);
              return (
                <article key={account.id}>
                  <div className="account-info">
                    <strong>{account.profile.name}</strong>
                    <span
                      className={account.active ? "access-on" : "access-off"}
                    >
                      {account.active ? "Активен" : "Отключён"}
                    </span>
                    <small>
                      {account.role === "manager" ? "Менеджер" : "Клиент"} ·
                      Логин {account.login}
                    </small>
                    {admin && account.role === "partner" && (
                      <small
                        className={!manager?.active ? "needs-manager" : ""}
                      >
                        {manager?.active
                          ? `Менеджер — ${manager.profile.name}`
                          : "Заказы недоступны. Назначь активного менеджера."}
                      </small>
                    )}
                    {account.role === "partner" &&
                      account.discounts.length > 0 && (
                        <small>Скидок — {account.discounts.length}</small>
                      )}
                    {admin && account.role === "manager" && account.active && (
                      <button
                        type="button"
                        className="account-add-client"
                        disabled={busy || loading}
                        onClick={() =>
                          openForm(emptyAccount("partner", account.id))
                        }
                      >
                        Добавить клиента этому менеджеру
                      </button>
                    )}
                  </div>
                  <fieldset
                    disabled={busy || loading}
                    className="portal-actions"
                  >
                    <button
                      className="btn btn-outline btn-sm"
                      onClick={() => openForm(structuredClone(account))}
                    >
                      <Pencil size={15} /> Изменить
                    </button>
                    <button
                      className="btn btn-outline btn-sm"
                      onClick={() => reset(account)}
                    >
                      <KeyRound size={15} /> Сбросить пароль
                    </button>
                    <button
                      className="btn btn-outline btn-sm"
                      onClick={() => changeAccess(account)}
                    >
                      {account.active ? (
                        <LockKeyhole size={15} />
                      ) : (
                        <LockKeyholeOpen size={15} />
                      )}
                      {account.active ? "Отключить" : "Включить"}
                    </button>
                    {admin && (
                      <button
                        className="btn btn-sm account-remove"
                        onClick={() => changeAccess(account, true)}
                      >
                        <Trash2 size={15} /> Удалить
                      </button>
                    )}
                  </fieldset>
                </article>
              );
            })}
          </div>
        </section>
      )}
      {view === "orders" && !loading && (
        <PartnerOrders
          orders={orders}
          reload={reload}
          admin={admin}
          management
        />
      )}
    </div>
  );
}
