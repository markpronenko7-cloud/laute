const normalize = value => String(value ?? "").trim().toLowerCase();

// Mirrors laute_portal_price for the editor only. Orders always use server prices.
export function previewDiscounts(products, rules, policy, limit) {
  const groups = { brand: new Map(), category: new Map(), article: new Map() };
  for (const { kind, key, percent } of rules) {
    if (!key || percent === "" || !Number.isFinite(Number(percent)) || percent < 0 || percent > limit)
      return { error: "Выбери товар, категорию или бренд и укажи процент в пределах лимита." };
    const id = kind === "category" ? key : normalize(key);
    if (groups[kind].has(id)) return { error: "Убери повторяющееся правило скидки." };
    groups[kind].set(id, Number(percent));
  }
  if (groups.brand.size && groups.category.size && policy === "reject")
    return { error: "Выбери, какая скидка действует при совпадении бренда и категории." };

  return { prices: products.map(product => {
    const brand = groups.brand.get(normalize(product.brand) || "laute");
    const category = groups.category.get(product.category);
    const article = groups.article.get(normalize(product.article));
    const fallback = policy === "best" ? Math.max(brand ?? 0, category ?? 0)
      : policy === "category" ? category ?? brand : brand ?? category;
    return { ...product, discount: article ?? fallback ?? 0 };
  }) };
}

export function discountSummary(prices) {
  const discounted = prices.filter(item => item.discount > 0);
  const rates = [...new Set(discounted.map(item => Number(item.discount)))].sort((a,b) => a - b);
  const percent = value => value.toLocaleString("ru-RU") + "%";
  const rate = rates.length > 1 ? percent(rates[0]) + " – " + percent(rates.at(-1))
    : rates.length ? "−" + percent(rates[0]) : "";
  const allLaute = discounted.length > 0 && discounted.every(p => normalize(p.brand) === "laute")
    && prices.every(p => p.brand && (normalize(p.brand) !== "laute" || p.discount > 0));
  const title = !discounted.length ? "Пока без скидок"
    : allLaute ? "Скидка на всю продукцию LAUTE"
    : discounted.length !== prices.length ? "Скидки на выбранные товары"
    : "Скидка на весь прайс-лист";
  return { discounted, rate, title };
}
