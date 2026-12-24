import { usePresence, exitProps } from './usePresence';
import { CartTrigger } from './modals/CartModal';
import { SiteAction } from './SiteAction';
import React, { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { useApp } from '../context/AppContext';
import { Globe, MapPin, User, Search, Menu, X } from 'lucide-react';
import { SmartSearch } from './SmartSearch';
import { smartSearchLabels, smartHints } from './CatalogSearchBar';
import { catalogRoute } from '../utils/catalogSearch';
import { useGlassSlide } from './useGlassSlide';
import { getNavigation, shortNavLabel } from '../utils/contentSettings';

export const Header = () => {
  const { lang, setLang, region, country, setCountry, geography, currentRoute, navigateTo, t, siteContent, openPartnerModal, openAuthModal } = useApp();
  const [isLangOpen, setIsLangOpen] = useState(false);
  const [isRegionOpen, setIsRegionOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const drawerVisible = usePresence(isMobileMenuOpen);
  const langVisible = usePresence(isLangOpen);
  const regionVisible = usePresence(isRegionOpen);
  const menuOpen = isLangOpen || isRegionOpen || isMobileMenuOpen;

  const navigation = getNavigation(siteContent, lang, t).filter(item => item.route !== 'contacts');
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const navSlide = useGlassSlide('.nav-link');
  const actionSlide = useGlassSlide('.header-search,.select-trigger,.mobile-toggle,.cabinet-btn,.btn-partner-cta');

  const langRef = useRef(null);
  const regionRef = useRef(null);
  const containerRef = useRef(null);
  const measureRef = useRef(null);

  // Start compact; measure the exact desktop markup before the first paint.
  const [isDesktopNavVisible, setIsDesktopNavVisible] = useState(false);

  useLayoutEffect(() => {
    const bar = containerRef.current;
    let frame = 0;
    const position = () => Math.max(0, Math.min(window.scrollY, document.documentElement.scrollHeight - window.innerHeight));
    let last = position();
    let distance = 0;
    setHidden(false);
    if (menuOpen) return;

    const update = () => {
      frame = 0;
      const y = position();
      const delta = y - last;
      last = y;
      if (y <= bar.parentElement.offsetHeight || bar.querySelector(':focus-visible')) {
        distance = 0;
        setHidden(false);
        return;
      }
      if (!delta) return;
      if (delta * distance < 0) distance = 0;
      distance += delta;
      if (distance >= 16) setHidden(true);
      if (distance <= -5) setHidden(false);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      cancelAnimationFrame(frame);
    };
  }, [menuOpen, currentRoute]);

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (langRef.current && !langRef.current.contains(e.target)) {
        setIsLangOpen(false);
      }
      if (regionRef.current && !regionRef.current.contains(e.target)) {
        setIsRegionOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('touchstart', handleOutsideClick, { passive: true });
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
    };
  }, []);

  useEffect(() => {
    setIsMobileMenuOpen(false);
    setIsLangOpen(false);
    setIsRegionOpen(false);
  }, [currentRoute]);

  useEffect(() => {
    if (!menuOpen) return;
    const drawer = isMobileMenuOpen && document.getElementById('mobile-navigation');
    const toggle = containerRef.current.querySelector('.mobile-toggle');
    const previous = document.body.style.overflow;
    if (drawer) {
      document.body.style.overflow = 'hidden';
      drawer.querySelector('button')?.focus({ preventScroll: true });
    }
    const handleKeyDown = event => {
      if (event.key === 'Escape') {
        const opener = drawer ? toggle : (isLangOpen ? langRef : regionRef).current.querySelector('button');
        opener.focus({ preventScroll: true });
        setIsMobileMenuOpen(false);
        setIsLangOpen(false);
        setIsRegionOpen(false);
      }
      if (drawer && event.key === 'Tab') {
        const items = [toggle, ...Array.from(drawer.querySelectorAll('button:enabled,select:enabled')).filter(el => el.getClientRects().length)];
        const index = items.indexOf(document.activeElement);
        event.preventDefault();
        items[(index + (event.shiftKey ? -1 : 1) + items.length) % items.length].focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      if (drawer) document.body.style.overflow = previous;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen, isMobileMenuOpen, isLangOpen]);

  const languageOptions = [
    { code: 'ru', label: 'РУС', full: 'Русский' },
    { code: 'kz', label: 'КАЗ', full: 'Қазақша' },
    { code: 'en', label: 'ENG', full: 'English' }
  ];

  const currentRegionObj = geography.find(item => item.id === country);
  const currentRegionLabel = currentRegionObj?.names?.[lang] || currentRegionObj?.names?.ru || country;

  const regionOptions = geography.filter(item => item.kind === 'country').map((reg) => ({
    code: reg.id,
    label: reg.names?.[lang] || reg.names?.ru || reg.id
  }));

  const handleNavClick = (route) => {
    setIsMobileMenuOpen(false);
    navigateTo(route);
  };

  const renderNavItem = (item, className) => {
    const active = currentRoute === item.route;
    const label = shortNavLabel(item.label);
    const classNames = `${className}${active ? ' active' : ''}`;
    return <button type="button" className={classNames} data-route={item.route} aria-current={active ? 'page' : undefined} onClick={() => handleNavClick(item.route)}>{label}</button>;
  };

  useLayoutEffect(() => {
    let frame = 0;
    let disposed = false;
    const checkHeaderFit = () => {
      if (disposed || !measureRef.current || !containerRef.current) return;
      // Identical markup includes real button padding, icons, gaps and active-link weight.
      const needed = measureRef.current.getBoundingClientRect().width;
      const available = containerRef.current.getBoundingClientRect().width;
      setIsDesktopNavVisible(window.innerWidth > 960 && available >= Math.ceil(needed) + 2);
    };
    const scheduleCheck = () => {
      if (disposed) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(checkHeaderFit);
    };
    checkHeaderFit();
    const observer = new ResizeObserver(scheduleCheck);
    observer.observe(containerRef.current);
    observer.observe(measureRef.current);
    document.fonts?.ready.then(scheduleCheck);
    document.fonts?.addEventListener('loadingdone', scheduleCheck);
    window.addEventListener('resize', scheduleCheck);
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.fonts?.removeEventListener('loadingdone', scheduleCheck);
      window.removeEventListener('resize', scheduleCheck);
    };
  }, [lang, region, currentRoute, currentRegionLabel, t, siteContent]);

  useEffect(() => {
    if (isDesktopNavVisible && isMobileMenuOpen) {
      setIsMobileMenuOpen(false);
    }
  }, [isDesktopNavVisible]);

  const logoSrc = `${import.meta.env.BASE_URL}laute-logo.png`;

  const renderHeaderContents = (measuring = false) => (
      <div className={`container header-container ${measuring ? 'header-measure' : ''}`} ref={measuring ? measureRef : containerRef}>
        {/* Left: Brand Logo & Main Nav */}
        <div className="header-left">
          <a 
            href={`${import.meta.env.BASE_URL}`} 
            className="brand-logo" 
            onClick={(e) => { e.preventDefault(); handleNavClick('home'); }}
            title="LAUTE — Официальный сайт"
          >
            <img 
              src={logoSrc} 
              alt="LAUTE" 
              className="brand-logo-img" 
              onError={(e) => {
                e.target.style.display = 'none';
                if (e.target.nextSibling) e.target.nextSibling.style.display = 'inline-block';
              }}
            />
            <span className="brand-name-fallback" style={{ display: 'none', fontWeight: 800, fontSize: '1.6rem', letterSpacing: '0.05em', color: '#0f172a' }}>
              LAUTE
            </span>
          </a>

          <nav className="nav-desktop" aria-label="Основная навигация">
            <ul className="nav-links glass-slide" {...(measuring ? {} : navSlide)}>
              {navigation.map(item => <li key={item.route}>{renderNavItem(item, 'nav-link')}</li>)}
            </ul>
          </nav>
        </div>

        {/* Right: Selectors & Actions */}
        <div className="header-right glass-slide" {...(measuring ? {} : actionSlide)}>
          <CartTrigger />
          <button type="button" className="header-search" title={smartSearchLabels[lang]} aria-label={smartSearchLabels[lang]}
            aria-haspopup="dialog" onClick={() => {
              setIsLangOpen(false);
              setIsRegionOpen(false);
              setSearchOpen(true);
            }}><Search size={21} aria-hidden="true" /></button>
          {/* Language Selector */}
          <div className="select-dropdown header-lang-dropdown" ref={measuring ? undefined : langRef}>
            <button
              type="button"
              className="select-trigger"
              onClick={() => {
                setIsLangOpen(prev => {
                  const next = !prev;
                  if (next) setIsRegionOpen(false);
                  return next;
                });
              }}
              aria-expanded={isLangOpen}
              aria-label={(t.nav.language || 'Язык сайта') + ' · ' + languageOptions.find(opt => opt.code === lang)?.full}
            >
              <Globe size={19} className="select-icon" />
              <span className="select-val">{lang === 'ru' ? 'РУС' : lang === 'kz' ? 'КАЗ' : 'ENG'}</span>
            </button>

            {!measuring && langVisible && (
              <div {...exitProps(isLangOpen)} className="dropdown-panel lang-panel">
                {languageOptions.map((opt) => (
                  <button
                    key={opt.code}
                    type="button"
                    className={`dropdown-option ${lang === opt.code ? 'active' : ''}`}
                    onClick={() => {
                      setLang(opt.code);
                      setIsLangOpen(false);
                    }}
                  >
                    <span className="opt-code">{opt.label}</span>
                    <span className="opt-label">{opt.full}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Region Selector */}
          <div className="select-dropdown header-region-dropdown" ref={measuring ? undefined : regionRef}>
            <button
              type="button"
              className="select-trigger"
              onClick={() => {
                setIsRegionOpen(prev => {
                  const next = !prev;
                  if (next) setIsLangOpen(false);
                  return next;
                });
              }}
              aria-expanded={isRegionOpen}
              title={currentRegionLabel} aria-label={(t.regions?.selectRegion || t.nav.region || 'Ваш регион') + ' · ' + currentRegionLabel}
            >
              <MapPin size={19} className="select-icon" />
              <span className="select-val">{country === "OTHER" ? "…" : country}</span>
            </button>

            {!measuring && regionVisible && (
              <div {...exitProps(isRegionOpen)} className="dropdown-panel region-panel">
                <div className="dropdown-header">
                  <p className="dropdown-desc">{t.regions?.regionDesc || 'Выберите регион, чтобы увидеть контакты и условия обращения в LAUTE.'}</p>
                </div>
                {regionOptions.map((opt) => (
                  <button
                    key={opt.code}
                    type="button"
                    className={`dropdown-option ${country === opt.code ? 'active' : ''}`}
                    onClick={() => {
                      setCountry(opt.code);
                      setIsRegionOpen(false);
                    }}
                  >
                    <MapPin size={14} style={{ opacity: 0.7 }} />
                    <span className="opt-label">{opt.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* B2B Client Cabinet */}
          <SiteAction controlId="header-1"
              type="button"
              className="btn btn-outline btn-sm cabinet-btn"
              onClick={openAuthModal}
              title={t.nav.clientCabinet || 'Кабинет партнера'}
              aria-label={t.nav.clientCabinet || 'Кабинет партнера'}
            >
              <User size={19} />
              <span className="cabinet-btn-label">{t.nav.clientCabinet || 'Кабинет партнёра'}</span>
            </SiteAction>

          {/* Main Wholesale Partner CTA */}
          <SiteAction controlId="header-2"
            type="button"
            className="btn btn-primary btn-partner-cta water-cta"
            onClick={openPartnerModal}
          >
            <span>{t.nav.requestQuote || 'Стать партнёром'}</span>
          </SiteAction>

          {/* Mobile Menu Toggle */}
          {!measuring && (
            <button
              type="button"
              className="mobile-toggle"
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              aria-label={{ ru:'Меню', en:'Menu', kz:'Мәзір' }[lang]}
              aria-expanded={isMobileMenuOpen}
              aria-controls="mobile-navigation"
            >
              {isMobileMenuOpen ? <X size={22} /> : <Menu size={22} />}
            </button>
          )}
        </div>
      </div>
  );

  return (
    <>
    {searchOpen && <SmartSearch label={smartSearchLabels[lang]} placeholder={smartHints[lang]}
      query={query} onQuery={setQuery} close={() => setSearchOpen(false)}
      onSearch={() => navigateTo(catalogRoute({ q:query.trim(), mode:'smart' }))} />}
    <header data-language={lang} onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget) && event.relatedTarget) {
        setIsLangOpen(false);
        setIsRegionOpen(false);
      }
    }} onFocus={()=>setHidden(false)} className={`header ${hidden && !menuOpen ? 'header-hidden' : ''} ${isDesktopNavVisible ? 'header-desktop-mode' : 'header-compact-mode'}`}>
      {renderHeaderContents()}

      {/* Mobile Drawer */}
      {drawerVisible && <>
        <div className="drawer-shade" {...exitProps(isMobileMenuOpen)} onClick={() => setIsMobileMenuOpen(false)} />
        <div {...exitProps(isMobileMenuOpen)} id="mobile-navigation" className="mobile-nav-drawer" role="dialog" aria-label={{ ru:'Меню', en:'Menu', kz:'Мәзір' }[lang]} aria-modal="true">
          <ul className="mobile-nav-links">
            {getNavigation(siteContent, lang, t).map(item => <li key={item.route}>{renderNavItem(item, 'mobile-nav-link')}</li>)}
          </ul>

          <div className="mobile-drawer-footer">
            <div className="mobile-selectors">
              <div className="mobile-select-group">
                <span className="mobile-select-label">{t.nav.language || 'Язык сайта'}:</span>
                <div className="lang-buttons">
                  {languageOptions.map((opt) => (
                    <button
                      key={opt.code}
                      type="button"
                      aria-pressed={lang === opt.code} className={`lang-btn ${lang === opt.code ? 'active' : ''}`}
                      onClick={() => {
                        containerRef.current.querySelector('.mobile-toggle').focus({ preventScroll: true });
                        setLang(opt.code);
                        setIsMobileMenuOpen(false);
                      }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mobile-select-group">
                <span className="mobile-select-label">{t.nav.region || 'Ваш регион'}:</span>
                <select className="drawer-region" value={country} aria-label={t.nav.region || 'Ваш регион'}
                  onChange={event => setCountry(event.target.value)}>
                  {regionOptions.map(opt => <option key={opt.code} value={opt.code}>{opt.label}</option>)}
                </select>
                <div className="region-chips">
                  {regionOptions.map((opt) => (
                    <button
                      key={opt.code}
                      type="button"
                      aria-pressed={country === opt.code} className={`region-chip ${country === opt.code ? 'active' : ''}`}
                      onClick={() => {
                        containerRef.current.querySelector('.mobile-toggle').focus({ preventScroll: true });
                        setCountry(opt.code);
                        setIsMobileMenuOpen(false);
                      }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="mobile-actions">
              <SiteAction controlId="header-3"
                type="button"
                className="btn btn-outline btn-full"
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  openAuthModal();
                }}
              >
                <User size={16} />
                <span>{t.nav.clientCabinet || 'Кабинет партнера'}</span>
              </SiteAction>
              <SiteAction controlId="header-4"
                type="button"
                className="btn btn-primary btn-full water-cta"
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  openPartnerModal();
                }}
              >
                <span>{t.nav.requestQuote || 'Стать партнёром'}</span>
              </SiteAction>
            </div>
          </div>
        </div>
      </>}

      {/* Same desktop markup, clipped and inert: no page overflow or keyboard focus. */}
      <div className="header-measure-clip" aria-hidden="true" inert="">
        {renderHeaderContents(true)}
      </div>
    </header>
    </>
  );
};
