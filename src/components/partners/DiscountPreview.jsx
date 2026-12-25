import React from "react";
import { discountSummary, previewDiscounts } from "../../utils/partnerDiscounts";

export function DiscountPreview({ products, form, limit }) {
  const preview = previewDiscounts(products, form.discounts, form.discountPolicy, limit);
  if (preview.error) return <p role="status" className="discount-warning">{preview.error}</p>;
  const { discounted, rate, title } = discountSummary(preview.prices);
  return (
    <div className="discount-preview">
      <small>Предпросмотр до сохранения</small>
      <div className="discount-overview" aria-live="polite">
        <strong>{rate}</strong>
        <div><b>{title}</b><p>Со скидкой {discounted.length} из {products.length}</p></div>
      </div>
      {discounted.length > 0 && <details>
        <summary>Показать товары со скидкой</summary>
        <ul tabIndex={0} aria-label="Товары со скидкой">
          {discounted.map(p => <li key={p.article}>
            <span>{p.article} · {p.name}</span><b>−{p.discount.toLocaleString("ru-RU")}%</b>
          </li>)}
        </ul>
      </details>}
    </div>
  );
}
