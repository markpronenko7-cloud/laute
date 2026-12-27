import { translations } from '../i18n/translations';
import { SiteAction } from './SiteAction';
import { getNavigation } from '../utils/contentSettings';
import React from 'react';
import { useApp } from '../context/AppContext';
import { Globe, MapPin, ArrowUp } from 'lucide-react';
import { withBrandWord } from '../utils/brandFormatter';

export const Footer = () => {
  const { lang, setLang, country, setCountry, geography, navigateTo, t, openPartnerModal, siteContent } = useApp();

  const [expanded, setExpanded] = React.useState(false);
  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  };

  const logoSrc = `${import.meta.env.BASE_URL}laute-logo.png`;
  const f = t.footer || {};
  const mapAnchor = 'company-v2-geography';
  const mapHref = import.meta.env.BASE_URL + 'company#' + mapAnchor;
  const openOfficeMap = event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigateTo('company', mapAnchor);
  };
  const legal = siteContent?.footer?.legalText;
  const legalText = legal && legal !== translations.ru.footer.legal ? legal : f.legal;

  return (
    <footer className="footer" data-expanded={expanded}>
      <div className="container">
        <a className="footer-office-map" href={mapHref} onClick={openOfficeMap}>
          <MapPin size={30} aria-hidden="true"/>
          <span className="footer-office-copy">
            <strong>{lang==='en'?'Contacts':lang==='kz'?'Байланыс':'Контакты'}</strong>
            <span>{lang==='en'?'Offices and warehouses on the map':lang==='kz'?'Картадағы кеңселер мен қоймалар':'Офисы и склады на карте'}</span>
          </span>
          <span aria-hidden="true">↗</span>
        </a>
        <div className="footer-top">
          {/* Brand */}
          <div className="footer-brand">
            <a
              href={`${import.meta.env.BASE_URL}admin`}
              className="brand-logo footer-admin-link"
              onClick={event => {
                if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                event.preventDefault();
                navigateTo('admin');
              }}
              aria-label={lang === 'en' ? 'LAUTE administration' : lang === 'kz' ? 'LAUTE басқару панелі' : 'Панель управления LAUTE'}
            >
              <img
                src={logoSrc}
                alt="LAUTE"
                className="brand-logo-img footer-logo-img"
                onError={(e) => {
                  e.target.style.display = 'none';
                  e.target.nextSibling.style.display = 'inline-block';
                }}
              />
              <span className="brand-name-fallback" style={{ display: 'none', fontWeight: 800, fontSize: '1.4rem', letterSpacing: '0.04em', color: '#FFFFFF' }}>LAUTE</span>
            </a>

            <button type="button" className="footer-expand" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
              {f.navCol || 'Навигация'} <span aria-hidden="true">{expanded ? '−' : '+'}</span>
            </button>
            <p className="footer-desc">
              {withBrandWord(siteContent?.footer?.brandDescription || f.brandDesc || 'LAUTE — завод смесителей, душевых систем, кухонных моек и комплектующих. Продукция для жилых пространств и профессиональных проектов.')}
            </p>

            <p className="footer-slogan">{lang === 'en' ? 'Our work is to take care of your profit' : lang === 'kz' ? 'Біздің жұмысымыз — сіздің табысыңызға қамқорлық' : 'Наша работа — это забота о вашей прибыли'}</p>
          </div>

          {/* Quick Links */}
          <div className="footer-col">
            <h4 className="footer-col-title">{f.navCol || 'Навигация'}</h4>
            <ul className="footer-links">
              {getNavigation(siteContent, lang, t).map(item => <li key={item.route}>
                <a className="footer-link-btn" href={item.route === 'contacts' ? mapHref : import.meta.env.BASE_URL + (item.route === 'home' ? '' : item.route)}
                  onClick={item.route === 'contacts' ? openOfficeMap : event => {
                    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                    event.preventDefault();
                    navigateTo(item.route);
                  }}>{item.label}</a>
              </li>)}
            </ul>
          </div>

          {/* Wholesale Partner Action */}
          <div className="footer-col footer-action-col">
            <h4 className="footer-col-title">{f.collabCol || 'Сотрудничество'}</h4>
            <p className="footer-action-desc">
              {withBrandWord(f.collabDesc || 'Обсуждайте ассортимент, условия сотрудничества и сервис с командой LAUTE.')}
            </p>
            <SiteAction controlId="footer-partner"
              type="button"
              className="btn btn-primary btn-full"
              onClick={openPartnerModal}
            >
              <span>{f.partnerBtn || 'Стать партнёром'}</span>
            </SiteAction>
            {/* Official Verified Social Networks */}
            <div className="footer-socials">
              <span className="footer-socials-label">{f.socialsLabel || 'Официальные страницы:'}</span>
              <div className="social-links-row">
                <a
                  href="https://www.instagram.com/laute.official.russia/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="social-btn"
                  title="LAUTE в Instagram"
                  aria-label="Instagram"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="2" y="2" width="20" height="20" rx="5" ry="5"></rect>
                    <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"></path>
                    <line x1="17.5" y1="6.5" x2="17.51" y2="6.5"></line>
                  </svg>
                  <span>Instagram</span>
                </a>

                <a
                  href="https://www.facebook.com/laute.official.russia/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="social-btn"
                  title="LAUTE в Facebook"
                  aria-label="Facebook"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"></path>
                  </svg>
                  <span>Facebook</span>
                </a>

                <a
                  href="https://www.youtube.com/channel/UCNr6GllBjjPC6mg0wyc-BOw"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="social-btn"
                  title="LAUTE на YouTube"
                  aria-label="YouTube"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M22.54 6.42a2.78 2.78 0 0 0-1.94-2C18.88 4 12 4 12 4s-6.88 0-8.6.46a2.78 2.78 0 0 0-1.94 2A29 29 0 0 0 1 11.75a29 29 0 0 0 .46 5.33A2.78 2.78 0 0 0 3.4 19c1.72.46 8.6.46 8.6.46s6.88 0 8.6-.46a2.78 2.78 0 0 0 1.94-2 29 29 0 0 0 .46-5.25 29 29 0 0 0-.46-5.33z"></path>
                    <polygon points="9.75 15.02 15.5 11.75 9.75 8.48 9.75 15.02"></polygon>
                  </svg>
                  <span>YouTube</span>
                </a>
              </div>
            </div>
          </div>
        </div>

        {/* Language & Region Controls */}
        <div className="footer-controls">
          <div className="footer-control-item">
            <Globe size={14} className="control-icon" />
            <span className="control-text">{t.nav.language || f.langLabel || 'Язык сайта'}</span>
            <div className="footer-pill-row">
              {[
                { code: 'ru', label: 'РУС' },
                { code: 'kz', label: 'КАЗ' },
                { code: 'en', label: 'ENG' }
              ].map((item) => (
                <button
                  key={item.code}
                  type="button"
                  aria-pressed={lang === item.code}
                  onClick={() => setLang(item.code)}
                  className={`footer-pill-btn ${lang === item.code ? 'active' : ''}`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="footer-control-item">
            <MapPin size={14} className="control-icon" />
            <span className="control-text">{t.nav.region || t.regions?.currentRegion || 'Ваш регион'}</span>
            <select
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="footer-region-select"
              aria-label={t.regions?.selectRegion || t.nav.region || 'Ваш регион'}
            >
              {geography.filter(item => item.kind === 'country').map((reg) => (
                <option key={reg.id} value={reg.id}>
                  {reg.names[lang] || reg.names.ru}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Footer Bottom Bar */}
        <div className="footer-bottom">
          <div className="footer-bottom-left">
            <p className="copyright">
              © 1998 LAUTE LTD. {f.rights || 'Все права защищены.'}
            </p>
            <div className="footer-legal-links">
              <span>{legalText}</span>
            </div>
          </div>

          <div className="footer-bottom-right">
            <button
              type="button"
              className="scroll-top-btn"
              onClick={scrollToTop}
              title="Наверх"
            >
              <span>{f.scrollTop || 'Наверх'}</span>
              <ArrowUp size={14} />
            </button>
          </div>
        </div>

      </div>
    </footer>
  );
};
