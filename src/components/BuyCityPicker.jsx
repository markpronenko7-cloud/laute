import React, { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, Check } from "lucide-react";
import { territoryName } from "../services/whereToBuyApi";

// Opening the picker always shows the country's full directory. Free input is
// still accepted for cities without a published location.
export function BuyCityPicker({ country, geography, lang, value, onChange, label, placeholder }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const input = useRef(null);
  const listId = useId();
  const cities = geography.filter(t => t.kind === "city" && t.country === country);
  useEffect(() => {
    if (open && active >= 0) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [open, active, listId]);
  const close = () => {
    setOpen(false);
    setActive(-1);
  };
  const choose = (city) => {
    if (!city) return;
    onChange(territoryName(city, lang));
    close();
  };
  return (
    <div className="buy-city-field" onBlur={e => {
      if (!e.currentTarget.contains(e.relatedTarget)) close();
    }}>
      <label htmlFor="buy-city">{label}</label>
      <div className="buy-city-control">
        <input id="buy-city" ref={input} role="combobox" aria-autocomplete="list"
          aria-expanded={open && cities.length > 0} aria-controls={open && cities.length > 0 ? listId : undefined}
          aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
          value={value} placeholder={placeholder} autoComplete="off" maxLength={160}
          onFocus={() => setOpen(true)} onClick={() => setOpen(true)}
          onChange={e => { onChange(e.target.value); close(); }}
          onKeyDown={e => {
            if (e.key === "Escape") { e.preventDefault(); close(); }
            if (["ArrowDown", "ArrowUp"].includes(e.key) && cities.length) {
              e.preventDefault(); setOpen(true);
              setActive(i => e.key === "ArrowDown" ? (i + 1) % cities.length : (i <= 0 ? cities.length - 1 : i - 1));
            }
            if (e.key === "Enter" && open && active >= 0) { e.preventDefault(); choose(cities[active]); }
          }} />
        <button type="button" aria-label={label} disabled={!cities.length} aria-expanded={open && cities.length > 0} aria-controls={open && cities.length > 0 ? listId : undefined}
          onClick={() => {
            if (open) close();
            else {
              input.current?.focus();
              setOpen(true);
            }
          }}><ChevronDown size={18} aria-hidden="true" /></button>
      </div>
      {open && cities.length > 0 && <ul id={listId} role="listbox" aria-label={label} className="buy-city-options">
        {cities.map((city, index) => {
          const name = territoryName(city, lang);
          return <li key={city.id} id={`${listId}-${index}`} role="option" aria-selected={value === name}
            className={active === index ? "is-active" : ""}
            onMouseDown={e => e.preventDefault()} onClick={() => choose(city)}>
            {name}{value === name && <Check size={16} aria-hidden="true" />}
          </li>;
        })}
      </ul>}
    </div>
  );
}
