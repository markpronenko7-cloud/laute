import React, { useCallback, useEffect, useState } from "react";
import { ArrowRight, Package, Search, Tag } from "lucide-react";
import { useApp } from "../context/AppContext";
import { portal, clearPartnerToken, money } from "../services/partnerApi";
import { PartnerManagement } from "../components/partners/PartnerManagement";
import { PartnerLogin } from "../components/partners/PartnerLogin";
import { PartnerOrders } from "../components/partners/PartnerOrders";
import { discountSummary } from "../utils/partnerDiscounts";
import "../styles/partners.css";

export function AccountPage() {
  const {
    partnerAccount,
    partnerPrices,
    partnerLoading,
    partnerError,
    refreshPartner,
    logoutPartner,
    navigateTo,
    products,
    clearCart,
    addToCart,
    openCartModal,
    openProductModal,
  } = useApp();
  const [orders, setOrders] = useState([]),
    [error, setError] = useState(""),
    [password, setPassword] = useState(""),
    [confirm, setConfirm] = useState(""),
    [busy, setBusy] = useState(false),
    [repeatPending, setRepeatPending] = useState(null),
    [changePassword, setChangePassword] = useState(false);
  const [discountSearch, setDiscountSearch] = useState("");
  const [discountOrder, setDiscountOrder] = useState("discount");
  const [discountsExpanded, setDiscountsExpanded] = useState(false);
  const productsByArticle = new Map(products.map((product) => [product.article, product]));
  const [priceView, setPriceView] = useState(null);
  const prices = Object.values(partnerPrices)
    .map(item => ({ ...item, brand: productsByArticle.get(item.article)?.brand }))
    .sort((a, b) => discountOrder === "article"
      ? a.article.localeCompare(b.article, "ru", { numeric: true })
      : b.discount - a.discount || a.article.localeCompare(b.article));
  const discountQuery = discountSearch.trim().toLocaleLowerCase("ru");
  const { discounted, title, rate } = discountSummary(prices);
  const matchingPrices = (priceView === "sale" ? discounted : prices).filter((item) =>
    `${item.article} ${item.title}`.toLocaleLowerCase("ru").includes(discountQuery),
  );
  const reload = useCallback(async () => {
    try {
      setOrders((await portal("orders")).orders);
      setError("");
    } catch (e) {
      setError(e.message);
    }
  }, []);
  useEffect(() => {
    setOrders([]);
    setPriceView(null);
    setDiscountSearch("");
    setDiscountsExpanded(false);
    if (partnerAccount?.role === "partner" && !partnerAccount.mustChange)
      reload();
  }, [partnerAccount?.id, partnerAccount?.mustChange, reload]);
  const savePassword = async (e) => {
    e.preventDefault();
    setError("");
    if (password !== confirm) {
      setError("Пароли не совпадают");
      return;
    }
    setBusy(true);
    try {
      await portal("password", { password });
      setPassword("");
      setConfirm("");
      setChangePassword(false);
      await refreshPartner();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const repeat = (order) => {
    const unavailable = order.items.filter(
      (i) =>
        !products.some(
          (p) => p.article === i.article && p.status === "АКТИВЕН",
        ),
    );
    if (unavailable.length) {
      setError(
        `Сейчас недоступны: ${unavailable.map((i) => i.article).join(", ")}. Обратись к менеджеру.`,
      );
      return;
    }
    setRepeatPending(order);
  };
  const confirmRepeat = () => {
    const order = repeatPending;
    if (!order) return;
    setRepeatPending(null);
    clearCart();
    order.items.forEach((i) =>
      addToCart(
        products.find((p) => p.article === i.article),
        i.quantity,
      ),
    );
    openCartModal();
  };
  if (partnerLoading && !partnerAccount)
    return <div className="partner-page">Загрузка кабинета…</div>;
  if (!partnerAccount)
    return (
      <div className="partner-page portal-login">
        {partnerError && (
          <p role="alert" className="portal-error">
            {partnerError}
          </p>
        )}
        <PartnerLogin />
      </div>
    );
  return (
    <div className="partner-page partner-dashboard">
      {partnerError && <p className="portal-error" role="alert">{partnerError}</p>}
      {repeatPending && <section className="portal-section" role="dialog" aria-label="Повторить заказ">
        <p>Заменить корзину заказом № {repeatPending.number}? Цены рассчитаем заново.</p>
        <div className="portal-actions"><button className="btn btn-primary btn-sm" onClick={confirmRepeat}>Заменить и рассчитать</button><button className="btn btn-outline btn-sm" onClick={() => setRepeatPending(null)}>Отмена</button></div>
      </section>}
      <header className="portal-heading partner-dashboard-header">
        <div>
          <small>
            {partnerAccount.role === "manager"
              ? "Кабинет менеджера"
              : "Кабинет партнёра"}
          </small>
          <h1>{partnerAccount.profile.name}</h1>
        </div>
        <div className="portal-actions">
          {!partnerAccount.mustChange && (
            <button
              className="btn btn-outline btn-sm"
              onClick={() => setChangePassword((v) => !v)}
            >
              Сменить пароль
            </button>
          )}
          <button
            className="btn btn-outline btn-sm"
            onClick={async () => {
              try {
                await portal("logout");
              } finally {
                clearPartnerToken();
                logoutPartner();
              }
            }}
          >
            Выйти
          </button>
        </div>
      </header>
      {error && (
        <p role="alert" className="portal-error">
          {error}
        </p>
      )}
      {partnerAccount.mustChange || changePassword ? (
        <form
          className="portal-section portal-form portal-login"
          onSubmit={savePassword}
        >
          <h2>
            {partnerAccount.mustChange ? "Задай свой пароль" : "Новый пароль"}
          </h2>
          <p>От 12 символов. Временный пароль нужно заменить.</p>
          <label>
            Новый пароль
            <input
              type="password"
              required
              minLength={12}
              maxLength={72}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <label>
            Повтори пароль
            <input
              type="password"
              required
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </label>
          <button className="btn btn-primary" disabled={busy}>
            {busy ? "Сохранение…" : "Сохранить пароль"}
          </button>
        </form>
      ) : partnerAccount.role === "manager" ? (
        <PartnerManagement />
      ) : (
        <>
          <div className="partner-dashboard-layout">
            <div className="partner-dashboard-main">
              <section className="portal-section partner-discount-panel">
                <div className="portal-heading">
                  <div>
                    <h2><Tag size={21} aria-hidden="true" /> Твои цены и скидки</h2>
                  </div>
                  <button className="btn btn-primary" onClick={() => navigateTo("catalog")}>
                    Открыть каталог <ArrowRight size={16} aria-hidden="true" />
                  </button>
                </div>
                {partnerLoading ? <p role="status">Загружаем персональные цены…</p>
                  : partnerError ? <button type="button" className="btn btn-outline" onClick={() => refreshPartner().catch(() => {})}>Обновить цены</button>
                  : prices.length === 0 ? <p>Прайс-лист пока пуст.</p>
                  : <>
                    <div className="discount-overview">
                      {rate && <strong>{rate}</strong>}
                      <div><b>{title}</b><p>Со скидкой {discounted.length} из {prices.length}</p></div>
                    </div>
                    <div className="price-switch">
                      {[...(discounted.length ? [["sale", "Товары со скидкой", discounted.length]] : []),
                        ["all", "Весь прайс", prices.length]].map(([key, label, count]) => (
                        <button key={key} type="button" aria-expanded={priceView === key}
                          aria-controls="partner-prices"
                          onClick={() => {
                            setPriceView(priceView === key ? null : key);
                            setDiscountSearch("");
                            setDiscountsExpanded(false);
                          }}>
                          {label} · {count} <span aria-hidden="true">{priceView === key ? "−" : "+"}</span>
                        </button>
                      ))}
                    </div>
                    <div id="partner-prices" hidden={!priceView}>
                      <div className="partner-discount-controls">
                      <label className="partner-discount-search">
                        <Search size={18} aria-hidden="true" />
                        <input type="search" aria-label="Поиск по товарам" placeholder="Название или артикул"
                          value={discountSearch} onChange={(event) => {
                            setDiscountSearch(event.target.value);
                            setDiscountsExpanded(false);
                          }} />
                      </label>
                      <select aria-label="Порядок сортировки товаров" value={discountOrder} onChange={(event) => {
                        setDiscountOrder(event.target.value);
                        setDiscountsExpanded(false);
                      }}>
                        <option value="discount">Сначала большая скидка</option>
                        <option value="article">По артикулу</option>
                      </select>
                      </div>
                      <ul className="partner-discount-list">
                        {(discountsExpanded ? matchingPrices : matchingPrices.slice(0, 8)).map((item) => {
                          const product = productsByArticle.get(item.article);
                          return (
                            <li key={item.article}>
                              <div className="partner-discount-product">
                                {product ? <button type="button" onClick={() => openProductModal(product)}>{item.title}</button> : <strong>{item.title}</strong>}
                                <small>{item.article}</small>
                              </div>
                              {item.discount > 0 && (
                                <span className="partner-discount-rate">−{Number(item.discount).toLocaleString("ru-RU")}%</span>
                              )}
                              <div className="partner-discount-price">
                                {item.price == null ? <span>Цена по запросу</span> : <>
                                  <div className="partner-personal-price">
                                    <small>Твоя цена</small>
                                    <strong>{money(item.price, item.currency)}</strong>
                                  </div>
                                  {item.basePrice > 0 && (
                                    <div className="partner-retail-price">
                                      <small>Розничная цена</small>
                                      <span>{money(item.basePrice, item.currency)}</span>
                                    </div>
                                  )}
                                </>}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                      {matchingPrices.length === 0 && <p>Товары не найдены.</p>}
                      {matchingPrices.length > 8 && (
                        <button type="button" className="btn btn-outline btn-sm" aria-expanded={discountsExpanded}
                          onClick={() => setDiscountsExpanded((expanded) => !expanded)}>
                          {discountsExpanded ? "Свернуть список" : `Показать все (${matchingPrices.length})`}
                        </button>
                      )}
                    </div>
                  </>}
              </section>
              <PartnerOrders orders={orders} reload={reload} repeat={repeat} />
            </div>
            <aside className="partner-dashboard-aside">
              <section className="portal-section">
                <h2><Package size={20} aria-hidden="true" /> Корзина</h2>
                <button className="btn btn-outline btn-sm" onClick={openCartModal}>Открыть корзину</button>
              </section>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
