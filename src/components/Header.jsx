import { SiteAction } from './SiteAction';
import React, { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { useApp } from '../context/AppContext';
import { Globe, MapPin, User, Menu, X, ChevronDown } from 'lucide-react';
import { getNavigation } from '../utils/contentSettings';

export const Header = () => {
  const { lang, setLang, region, country, setCountry, geography, currentRoute, navigateTo, t, siteContent, openPartnerModal, openAuthModal } = useApp();
  const [isLangOpen, setIsLangOpen] = useState(false);
  const [isRegionOpen, setIsRegionOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const menuOpen = isLangOpen || isRegionOpen || isMobileMenuOpen;

  const navigation = getNavigation(siteContent, lang, t);

  const langRef = useRef(null);
  const regionRef = useRef(null);
  const containerRef = useRef(null);
  const measureRef = useRef(null);

  // Start compact; measure the exact desktop markup before the first paint.
  const [isDesktopNavVisible, setIsDesktopNavVisible] = useState(false);

  useLayoutEffect(() => {
    const bar = containerRef.current;
    let frame = 0;
    let last = Math.max(0, window.scrollY);
    let down = 0;
    setHidden(false);
    const update = () => {
      frame = 0;
      const y = Math.max(0, Math.min(window.scrollY, document.documentElement.scrollHeight - innerHeight));
      const delta = y - last;
      last = y;
      if (menuOpen || bar.parentElement.contains(document.activeElement) || y <= bar.offsetHeight || delta < 0) {
        down = 0;
        setHidden(false);
      } else if ((down += delta) >= 24) {
        setHidden(true);
        return;
      }
      // Sample the section beneath each control. Photos have light lettering
      // with a dark shadow, solid sections use the opposite foreground.
      const controls = bar.querySelectorAll('.brand-logo,.nav-link,.select-trigger,.cabinet-btn,.mobile-toggle,.btn-partner-cta');
      const tones = Array.from(controls, control => {
        const rect = control.getBoundingClientRect();
        if (!rect.width) return false;
        const stack = document.elementsFromPoint(rect.left + rect.width / 2, bar.offsetHeight / 2);
        for (const el of stack) {
          if (bar.parentElement.contains(el)) continue;
          if (el.matches('img,video,.buy-heading,.service-hero,.hero-slide-bg,.hero-slide-overlay')) return true;
          const style = getComputedStyle(el);
          if (style.backgroundImage.includes('url(')) return true;
          const rgb = style.backgroundColor.match(/[\d.]+/g)?.map(Number);
          if (rgb && (rgb[3] ?? 1) > .65) return .299*rgb[0] + .587*rgb[1] + .114*rgb[2] < 145;
        }
        return false;
      });
      controls.forEach((el,i) => el.toggleAttribute('data-light', tones[i]));
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    window.addEventListener('scroll', schedule, { passive:true });
    window.addEventListener('resize', schedule);
    document.addEventListener('load', schedule, true);
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      document.removeEventListener('load', schedule, true);
      cancelAnimationFrame(frame);
    };
  }, [menuOpen, currentRoute, isDesktopNavVisible, lang, siteContent]);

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

  // Close mobile drawer on route change or escape key, and prevent body scroll when open
  useEffect(() => {
    if (isMobileMenuOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setIsMobileMenuOpen(false);
        setIsLangOpen(false);
        setIsRegionOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isMobileMenuOpen]);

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
    const label = item.route === 'service' ? <span>{item.label}</span> : item.label;
    const classNames = `${className}${active ? ' active' : ''}`;
    if (item.route === 'contacts') {
      return <a className={classNames} href={`${import.meta.env.BASE_URL}contacts`} aria-current={active ? 'page' : undefined}
        onClick={event => {
          if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          handleNavClick(item.route);
        }}>{label}</a>;
    }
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
            <span className="brand-name-fallback" style={{ display: 'none', fontWeight: 800, fontSize: '1.6rem', letterSpacing: '0.05em', color: '#FFFFFF' }}>
              LAUTE
            </span>
          </a>

          <nav className="nav-desktop" aria-label="Основная навигация">
            <ul className="nav-links">
              {navigation.map(item => <li key={item.route}>{renderNavItem(item, 'nav-link')}</li>)}
            </ul>
          </nav>
        </div>

        {/* Right: Selectors & Actions */}
        <div className="header-right">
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
              aria-label={t.nav.language || 'Язык сайта'}
            >
              <Globe size={19} className="select-icon" />
              <span className="select-val">{lang === 'ru' ? 'РУС' : lang === 'kz' ? 'КАЗ' : 'ENG'}</span>
              <ChevronDown size={13} className={`arrow-icon ${isLangOpen ? 'open' : ''}`} />
            </button>

            {!measuring && isLangOpen && (
              <div className="dropdown-panel lang-panel">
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
              <span className="select-val">{currentRegionLabel}</span>
              <ChevronDown size={13} className={`arrow-icon ${isRegionOpen ? 'open' : ''}`} />
            </button>

            {!measuring && isRegionOpen && (
              <div className="dropdown-panel region-panel">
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
              aria-label="Меню"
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
    <header data-language={lang} onFocus={()=>setHidden(false)} className={`header ${hidden && !menuOpen ? 'header-hidden' : ''} ${isDesktopNavVisible ? 'header-desktop-mode' : 'header-compact-mode'}`}>
      {renderHeaderContents()}

      {/* Mobile Drawer */}
      {isMobileMenuOpen && (
        <div id="mobile-navigation" className="mobile-nav-drawer" role="dialog" aria-label="Меню" aria-modal="true">
          <ul className="mobile-nav-links">
            {navigation.map(item => <li key={item.route}>{renderNavItem(item, 'mobile-nav-link')}</li>)}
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
                      className={`lang-btn ${lang === opt.code ? 'active' : ''}`}
                      onClick={() => {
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
                <div className="region-chips">
                  {regionOptions.map((opt) => (
                    <button
                      key={opt.code}
                      type="button"
                      className={`region-chip ${country === opt.code ? 'active' : ''}`}
                      onClick={() => {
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
      )}

      {/* Same desktop markup, clipped and inert: no page overflow or keyboard focus. */}
      <div className="header-measure-clip" aria-hidden="true" inert="">
        {renderHeaderContents(true)}
      </div>
    </header>
  );
};
