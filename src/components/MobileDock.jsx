import React from 'react';
import { House, LayoutGrid, ShoppingBag, Wrench, MapPin } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { getNavigation } from '../utils/contentSettings';

const tabs = [
  ['home', House, 'Главная', 'Басты', 'Home'],
  ['catalog', LayoutGrid, 'Каталог', 'Каталог', 'Catalog'],
  ['cart', ShoppingBag, 'Корзина', 'Себет', 'Cart'],
  ['service', Wrench, 'Сервис', 'Сервис', 'Service'],
  ['where-to-buy', MapPin, 'Магазины', 'Дүкендер', 'Stores']
];

export function MobileDock() {
  const { currentRoute, navigateTo, openCartModal, cartTotalUnits, siteContent, lang, t } = useApp();
  const routes = getNavigation(siteContent, lang, t);
  return <nav className="mobile-dock" aria-label={{ru:'Быстрый доступ',kz:'Жылдам қол жеткізу',en:'Quick access'}[lang]}>
    {tabs.map(([route, Icon, ru, kz, en]) => {
      const cart = route === 'cart';
      if (!cart && !routes.some(item => item.route === route)) return null;
      const label = {ru,kz,en}[lang];
      return <button key={route} type="button" className={'dock-' + route}
        aria-current={currentRoute === route ? 'page' : undefined}
        aria-label={cart ? label + ' · ' + cartTotalUnits : label}
        aria-haspopup={cart ? 'dialog' : undefined}
        onClick={() => cart ? openCartModal() : navigateTo(route)}>
        <span><Icon size={20} aria-hidden="true" />
          {cart && cartTotalUnits > 0 && <b key={cartTotalUnits} aria-hidden="true">{cartTotalUnits > 99 ? '99+' : cartTotalUnits}</b>}
        </span>
        {label}
      </button>;
    })}
  </nav>;
}
