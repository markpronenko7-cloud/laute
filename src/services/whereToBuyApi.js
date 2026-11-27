import { SUPABASE_CONFIG, getAuthToken } from "./adminApi";

// Only the server selects recipients. Public payloads never contain internal contacts.
export async function buyApi(action, data = {}, token = getAuthToken()) {
  const response = await fetch(`${SUPABASE_CONFIG.url}/rest/v1/rpc/laute_buy`, {
    method: "POST",
    signal: AbortSignal.timeout(20000),
    headers: {
      apikey: SUPABASE_CONFIG.anonKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ p_action: action, p_token: token, p_data: data }),
  });
  const result = await response.json();
  if (!response.ok || result.success === false) {
    const error = new Error(
      result.error || result.message || "Не удалось выполнить запрос",
    );
    error.code = result.code;
    throw error;
  }
  return result;
}

export const territoryName = (territory, lang = "ru") =>
  territory?.names?.[lang] || territory?.names?.ru || territory?.id || "";
export const countryForRegion = (region) =>
  ({
    siberia: "RU",
    moscow: "RU",
    kz: "KZ",
    almaty: "KZ",
    china: "CN",
    usa: "US",
    uae: "AE",
  })[region] ||
  (String(region).startsWith("country:") ? region.slice(8) : "RU");
export const regionForCountry = (country) =>
  ({ RU: "siberia", KZ: "kz", CN: "china", US: "usa", AE: "uae" })[country] ||
  `country:${country}`;
export const buyRoute = (values = {}) =>
  `where-to-buy?${new URLSearchParams(Object.entries(values).filter(([, v]) => v != null && v !== ""))}`;

// Spreadsheet applications must not interpret a free-text city/model as a formula.
export function demandCsv(rows) {
  const cell = (value) =>
    '"' +
    String(value ?? "")
      .replace(/^[=+@\-\t\r]/, "'$&")
      .replaceAll('"', '""') +
    '"';
  return (
    "\uFEFF" +
    [
      ["Страна", "Город", "Модель", "Тип", "Нет магазина", "Заявок"],
      ...rows.map((r) => [
        r.country,
        r.city,
        r.sku,
        r.type,
        r.no_store ? "Да" : "Нет",
        r.count,
      ]),
    ]
      .map((row) => row.map(cell).join(";"))
      .join("\r\n")
  );
}
