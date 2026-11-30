import React, { useEffect, useRef, useState } from "react";
import { MapPin, Phone, CheckCircle2 } from "lucide-react";
import { useApp } from "../context/AppContext";
import { buyApi, territoryName } from "../services/whereToBuyApi";
import { whereToBuyCopy } from "../data/whereToBuyCopy";
import { BuyCityPicker } from "../components/BuyCityPicker";
import { getPublicContacts } from "../utils/siteContacts";
import "./where-to-buy.css";

export function StoreCard({ point, lang, copy, city, type = "retail" }) {
  const [map, setMap] = useState(false);
  const d = point.data,
    name = d.names?.[lang] || d.name;
  const coordinates = Number.isFinite(d.lat) && Number.isFinite(d.lng);
  const target = d.address ? [d.address, city].filter(Boolean).join(", ") : coordinates ? `${d.lat},${d.lng}` : "";
  return (
    <article className="buy-store">
      <div className="buy-store-details">
        {copy.kinds && <span className="buy-point-kind">{copy.kinds[point.kind]} · {(d.functions || []).map(f => copy.functions[f]).filter(Boolean).join(" · ")}</span>}
        <h3>{name}</h3>
        {d.address && <p>{d.address}</p>}
        {d.hours && <p className="buy-hours">{d.hours}</p>}
        <p className="buy-service-note">{type === "wholesale"
          ? d.functions?.includes("wholesale") ? copy.wholesaleAvailable : copy.wholesaleNotListed
          : d.functions?.includes("retail") ? copy.retailAvailable : copy.retailNotListed}</p>
        {!d.functions?.some(f => ["retail", "wholesale", "factory_supply"].includes(f)) && <p className="buy-hours">{copy.contactOnly}</p>}
        {d.pickup && <p className="buy-pickup">{copy.pickup}</p>}
      </div>
      <div className="buy-store-contact">
        {d.phone && <a className="buy-phone" href={"tel:" + d.phone.replace(/[^+\d]/g, "")}>
          {d.phone}
        </a>}
        {d.email && <a href={"mailto:" + d.email}>{d.email}</a>}
      </div>
      <div className="buy-actions">
        {d.phone && <a
          className="btn btn-primary"
          href={"tel:" + d.phone.replace(/[^+\d]/g, "")}
        >
          <Phone size={16} aria-hidden="true" />
          {copy.call}
        </a>}
        {(coordinates || d.address) && <a
          className="btn buy-secondary"
          href={
            "https://www.google.com/maps/dir/?api=1&destination=" +
            encodeURIComponent(target)
          }
          target="_blank"
          rel="noreferrer"
        >
          <MapPin size={16} aria-hidden="true" />
          {copy.route}
        </a>}
        {d.website && (
          <a href={d.website} target="_blank" rel="noreferrer">
            {copy.website}
          </a>
        )}
        {coordinates && (
          <button
            type="button"
            className="buy-text-button"
            aria-expanded={map}
            onClick={() => setMap(!map)}
          >
            {map ? copy.closeMap : copy.map}
          </button>
        )}
      </div>
      {map && (
        <iframe
          title={name}
          loading="lazy"
          referrerPolicy="no-referrer"
          src={d.address
            ? `https://maps.google.com/maps?q=${encodeURIComponent(target)}&output=embed`
            : `https://www.openstreetmap.org/export/embed.html?bbox=${d.lng - 0.008},${d.lat - 0.006},${d.lng + 0.008},${d.lat + 0.006}&layer=mapnik&marker=${d.lat},${d.lng}`}
        />
      )}
    </article>
  );
}

export const WhereToBuyPage = () => {
  const {
    lang,
    country,
    setCountry,
    geography,
    selectedCity,
    setSelectedCity,
    routeSearch,
    navigateTo,
    siteContent,
  } = useApp();
  const c = whereToBuyCopy[lang] || whereToBuyCopy.ru;
  const params = new URLSearchParams(routeSearch);
  const [type, setType] = useState(
    params.get("type") === "wholesale" ? "wholesale" : "retail",
  );
  const [sku, setSku] = useState(params.get("article") || "");
  const [model] = useState(params.get("model") || "");
  const [productUrl] = useState(params.get("product_url") || "");
  const [result, setResult] = useState(null),
    [searching, setSearching] = useState(false),
    [searchError, setSearchError] = useState(false),
    [refresh, setRefresh] = useState(0);
  const [formOpen, setFormOpen] = useState(false),
    [channel, setChannel] = useState("phone"),
    [contact, setContact] = useState(""),
    [company, setCompany] = useState(""),
    [comment, setComment] = useState(""),
    [consent, setConsent] = useState(false);
  const [policy, setPolicy] = useState(false),
    [sending, setSending] = useState(false),
    [error, setError] = useState(""),
    [saved, setSaved] = useState(null);
  const pending = useRef(false),
    attempt = useRef(null),
    formRef = useRef(null),
    responseRef = useRef(null),
    contextApplied = useRef(false);
  useEffect(() => {
    if (contextApplied.current) return;
    contextApplied.current = true;
    if (params.get("country")) setCountry(params.get("country"));
    if (params.get("city"))
      setSelectedCity(params.get("city"), params.get("country") || country);
  }, []);
  useEffect(() => {
    let current = true;
    setResult(null);
    setSearchError(false);
    if (!selectedCity.trim()) {
      setSearching(false);
      return;
    }
    setSearching(true);
    const timer = setTimeout(
      () =>
        buyApi("search", { country, city: selectedCity, type }, null)
          .then((data) => {
            if (current) setResult(data);
          })
          .catch(() => {
            if (current) setSearchError(true);
          })
          .finally(() => {
            if (current) setSearching(false);
          }),
      280,
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [country, selectedCity, type, refresh]);
  useEffect(() => {
    const update = () => setRefresh((v) => v + 1);
    window.addEventListener("focus", update);
    window.addEventListener("laute:buy-updated", update);
    const timer = setInterval(update, 60000);
    return () => {
      window.removeEventListener("focus", update);
      window.removeEventListener("laute:buy-updated", update);
      clearInterval(timer);
    };
  }, []);
  useEffect(() => {
    if (formOpen && !saved)
      formRef.current
        ?.querySelector("input:not([type=checkbox]),select")
        ?.focus();
  }, [formOpen]);
  useEffect(() => {
    if (saved) responseRef.current?.focus();
  }, [saved]);
  const openForm = () => {
    setFormOpen(true);
    requestAnimationFrame(() =>
      formRef.current?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "start" }),
    );
  };
  const submit = async (event) => {
    event.preventDefault();
    if (pending.current) return;
    const data = {
      country,
      city: selectedCity.trim(),
      type,
      sku: sku.trim(),
      model,
      product_url: productUrl,
      channel,
      contact: contact.trim(),
      company: company.trim(),
      comment: comment.trim(),
      consent,
      language: lang,
      source: productUrl ? "catalog_product" : "where-to-buy",
    };
    const signature = JSON.stringify(data);
    if (attempt.current?.signature !== signature)
      attempt.current = { signature, key: crypto.randomUUID() };
    pending.current = true;
    setSending(true);
    setError("");
    try {
      setSaved(
        await buyApi(
          "submit",
          { ...data, idempotency_key: attempt.current.key },
          null,
        ),
      );
    } catch {
      setError(c.error);
    } finally {
      pending.current = false;
      setSending(false);
    }
  };
  const international =
    result?.international && !["RU", "KZ"].includes(country);
  const action =
    type === "wholesale"
      ? c.price
      : international
        ? c.international
        : result?.has_representative
          ? c.ask
          : c.askDelivery;
  const partnerRoute = `partners?${new URLSearchParams({ country, city: selectedCity })}`;
  // Manufacturing contacts belong on Contacts unless sales are explicitly listed.
  const localContacts = (result?.contacts || []).filter(point => point.kind !== "factory"
    || point.data.functions?.some(service => ["retail", "wholesale"].includes(service)));
  const focusSearch = (event) => {
    event.preventDefault();
    document.getElementById("buy-city")?.focus({ preventScroll: true });
    document.getElementById("buy-search")?.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
      block: "start",
    });
  };
  return (
    <div className="page-wrapper buy-page">
      <header className="buy-heading">
        <div className="container buy-hero">
          <div>
            <h1>{c.title}</h1>
          </div>
          <div className="buy-hero-intro">
            <p>{c.subtitle}</p>
            <a
              className="btn buy-search-link"
              href="#buy-search"
              onClick={focusSearch}
            >
              {c.findStore}
            </a>
          </div>
        </div>
      </header>
      <section
        className="container buy-body"
        id="buy-search"
        aria-label={c.findStore}
      >
        <div className="buy-search-top">
          <h2>{c.searchTitle}</h2>
          <div className="buy-tabs" role="group" aria-label={c.title}>
            {["retail", "wholesale"].map((tab) => (
              <button
                type="button"
                key={tab}
                aria-pressed={type === tab}
                onClick={() => {
                  setType(tab);
                  setSaved(null);
                }}
              >
                {c[tab]}
              </button>
            ))}
          </div>
        </div>
        <div className="buy-geography">
          <label>
            {c.country}
            <select
              value={country}
              onChange={(e) => {
                setCountry(e.target.value);
                setSaved(null);
              }}
            >
              {geography
                .filter((t) => t.kind === "country")
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {territoryName(t, lang)}
                  </option>
                ))}
            </select>
          </label>
          <BuyCityPicker key={country} country={country} geography={geography} lang={lang}
            value={selectedCity} label={c.city} placeholder={c.cityHint}
            onChange={city => { setSelectedCity(city); setSaved(null); }} />
        </div>
        <div className="buy-results" aria-live="polite" aria-busy={searching}>
          {!selectedCity.trim() ? (
            <p className="buy-empty">{c.choose}</p>
          ) : searching ? (
            <p className="buy-empty">{c.loading}</p>
          ) : searchError ? (
            <div className="buy-empty">
              <p>{c.searchError}</p>
              <button
                className="btn buy-secondary"
                onClick={() => setRefresh((v) => v + 1)}
              >
                {c.retry}
              </button>
            </div>
          ) : (
            result && (
              <>
                {type === "retail" && result.stores.length > 0 ? (
                  <div className="buy-stores">
                    <div className="buy-results-heading">
                      <h2>{c.stores}</h2>
                      <span>{selectedCity}</span>
                    </div>
                    {result.stores.map((point) => (
                      <StoreCard
                        key={point.id}
                        point={point}
                        city={selectedCity}
                        lang={lang}
                        copy={c}
                        type={type}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="buy-result-card">
                    <div className="buy-result-copy">
                      <span className="buy-eyebrow">
                        {territoryName(
                          geography.find((t) => t.id === country),
                          lang,
                        )}{" "}
                        · {selectedCity}
                      </span>
                      <h2>
                        {type === "wholesale"
                          ? c.price
                          : result.has_representative
                            ? c.representative
                            : c.delivery}
                      </h2>
                      {type === "wholesale" && (
                        <p>{result.team?.[lang] || c.team}. {c.priceHelp}</p>
                      )}
                      {type === "retail" && <p>{c.noStores}</p>}
                    </div>
                    <button className="btn btn-primary" onClick={openForm}>
                      {action}
                    </button>
                  </div>
                )}
                {type === "retail" && result.stores.length > 0 && (
                  <button className="buy-text-button" onClick={openForm}>
                    {c.query}
                  </button>
                )}
                {localContacts.length > 0 && <div className="buy-local-contacts">
                  <h2>{type === "wholesale" ? c.wholesaleContacts : c.localContacts}</h2>
                  <p className="buy-contacts-explanation">{c.contactsHelp}</p>
                  {localContacts.map(point => <StoreCard key={point.id} point={point} city={selectedCity} lang={lang} copy={c} type={type} />)}
                </div>}
              </>
            )
          )}
        </div>
        {saved ? (
          <div
            className="buy-success"
            role="status"
            tabIndex={-1}
            ref={responseRef}
          >
            <CheckCircle2 size={28} />
            <h2>
              {c.success} № {saved.number}
            </h2>
            <p>
              {c.reply}: {saved.channel === "phone" ? c.phone : c.email}
            </p>
            <button
              className="btn buy-secondary"
              onClick={() => {
                setSaved(null);
                setFormOpen(false);
                attempt.current = null;
              }}
            >
              {c.another}
            </button>
          </div>
        ) : (
          formOpen && (
            <form className="buy-form" ref={formRef} onSubmit={submit}>
              <div className="buy-form-heading">
                <div>
                  <h2>{type === "wholesale" ? c.price : c.query}</h2>
                  <p>
                    {territoryName(
                      geography.find((t) => t.id === country),
                      lang,
                    )}{" "}
                    · {selectedCity} · {c[type]}
                  </p>
                </div>
                <p>{type === "wholesale" ? c.priceHelp : c.requestHelp}</p>
              </div>
              <fieldset disabled={sending}>
                <label>
                  {c.sku}
                  <input
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    maxLength={100}
                  />
                </label>
                {productUrl && /^https?:\/\//.test(productUrl) && (
                  <a href={productUrl}>
                    {c.product}: {model || sku}
                  </a>
                )}
                {type === "wholesale" && (
                  <label>
                    {c.company}
                    <input
                      required
                      value={company}
                      onChange={(e) => setCompany(e.target.value)}
                      maxLength={250}
                      autoComplete="organization"
                    />
                  </label>
                )}
                <div className="buy-form-row">
                  <label>
                    {c.channel}
                    <select
                      value={channel}
                      onChange={(e) => {
                        setChannel(e.target.value);
                        setContact("");
                      }}
                    >
                      <option value="phone">{c.phone}</option>
                      <option value="email">{c.email}</option>
                    </select>
                  </label>
                  <label>
                    {channel === "phone" ? c.phone : c.email}
                    <input
                      type={channel === "phone" ? "tel" : "email"}
                      required
                      value={contact}
                      onChange={(e) => setContact(e.target.value)}
                      maxLength={250}
                      autoComplete={channel === "phone" ? "tel" : "email"}
                    />
                  </label>
                </div>
                <label>
                  {c.comment}
                  <textarea
                    rows={3}
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    maxLength={3000}
                  />
                </label>
                <label className="buy-consent">
                  <input
                    type="checkbox"
                    required
                    checked={consent}
                    onChange={(e) => setConsent(e.target.checked)}
                  />
                  <span>
                    {c.consent}{" "}
                    <a
                      href="#buy-policy"
                      onClick={(e) => {
                        e.preventDefault();
                        setPolicy(true);
                      }}
                    >
                      {c.policy}
                    </a>
                  </span>
                </label>
              </fieldset>
              {error && (
                <p className="buy-error" role="alert">
                  {error}
                </p>
              )}
              <button
                className="btn btn-primary"
                disabled={sending || !selectedCity.trim()}
                aria-busy={sending}
              >
                {sending ? c.sending : c.submit}
              </button>
              <p className="buy-fineprint">{c.unavailable}</p>
            </form>
          )
        )}
        <footer className="buy-links">
          <a
            href={import.meta.env.BASE_URL + partnerRoute}
            onClick={(e) => {
              if (e.ctrlKey || e.metaKey) return;
              e.preventDefault();
              navigateTo(partnerRoute);
            }}
          >
            {c.partnership}
          </a>
          <a
            href={import.meta.env.BASE_URL + "contacts"}
            onClick={(e) => {
              if (e.ctrlKey || e.metaKey) return;
              e.preventDefault();
              navigateTo("contacts");
            }}
          >
            {c.allContacts}
          </a>
        </footer>
      </section>
      {policy && (
        <div
          className="buy-policy"
          role="dialog"
          aria-modal="true"
          aria-labelledby="buy-policy-title"
          onKeyDown={(e) => {
            if (e.key === "Escape") setPolicy(false);
          }}
        >
          <div>
            <h2 id="buy-policy-title">{c.policyTitle}</h2>
            <p>{c.policyText.replaceAll('{contactEmail}', () => getPublicContacts(siteContent).privacyEmail)}</p>
            <button
              className="btn btn-primary"
              autoFocus
              onClick={() => setPolicy(false)}
            >
              {c.close}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
