import { noVisitors } from '../data/offices';
import { OfficeLinks } from './OfficeLinks';
import React, { useEffect, useId, useRef, useState } from 'react';
import { ArrowUpRight, Globe2, Minus, Plus } from 'lucide-react';
import 'leaflet/dist/leaflet.css';

export const validLocation = item => item && item.lat !== null && item.lng !== null && item.lat !== '' && item.lng !== '' && Number.isFinite(Number(item.lat)) && Number.isFinite(Number(item.lng)) && Math.abs(Number(item.lat)) <= 85 && Math.abs(Number(item.lng)) <= 180;
export const locationName = (item, lang) => item.title.split(' / ')[lang === 'en' ? 1 : lang === 'kz' && item.title.split(' / ')[2] ? 2 : 0] || item.title;
export const addressQuery = (item, lang) => item.desc.includes(' · ') ? item.desc.split(' · ').slice(1).join(' · ').replace(/\s*\(.*\)$/, '') : locationName(item, lang);
const copy = {
  ru: { index: 'LAUTE / МЕЖДУНАРОДНАЯ СЕТЬ', cities: 'Точки присутствия', choose: 'Выбери город', world: 'Вся сеть', plus: 'Приблизить', minus: 'Отдалить', route: 'Найти адрес', hint: 'Перетаскивай · Ctrl + колесо · два пальца на телефоне', select: 'От мира — к твоему городу.', detail: 'Выбери точку на карте или город в списке — здесь появятся сведения об офисе или складе.', missing: 'Точный уличный адрес в источнике не опубликован.', source: 'Адреса из материалов LAUTE', note: 'Уточни адрес и режим работы перед визитом.', unavailable: 'Подложка карты недоступна. Адреса и поиск маршрута работают.', loading: 'Загружаем карту', map: 'Карта офисов и складов LAUTE' },
  en: { index: 'LAUTE / INTERNATIONAL NETWORK', cities: 'Our locations', choose: 'Choose a city', world: 'All locations', plus: 'Zoom in', minus: 'Zoom out', route: 'Find the address', hint: 'Drag · Ctrl + scroll · pinch on your phone', select: 'From the world to your city.', detail: 'Choose a map point or a city to see the office or warehouse details.', missing: 'The source does not publish a street address.', source: 'Addresses from LAUTE materials', note: 'Confirm the address and opening hours before visiting.', unavailable: 'Map tiles are unavailable. Addresses and route search still work.', loading: 'Loading map', map: 'LAUTE offices and warehouses map' },
  kz: { index: 'LAUTE / ХАЛЫҚАРАЛЫҚ ЖЕЛІ', cities: 'Біздің мекендер', choose: 'Қаланы таңдаңыз', world: 'Барлық мекендер', plus: 'Жақындату', minus: 'Алыстату', route: 'Мекенжайды табу', hint: 'Сүйреңіз · Ctrl + айналдыру · телефонда екі саусақ', select: 'Әлемнен сенің қалаңа дейін.', detail: 'Кеңсе немесе қойма мәліметін көру үшін карта нүктесін немесе қаланы таңдаңыз.', missing: 'Дереккөзде нақты көше мекенжайы жарияланбаған.', source: 'LAUTE материалдарындағы мекенжайлар', note: 'Нүктелер бастапқы картаға сәйкес. Бармас бұрын мекенжай мен жұмыс уақытын нақтылаңыз.', unavailable: 'Карта қабаты қолжетімсіз. Мекенжайлар мен бағыт іздеу жұмыс істейді.', loading: 'Карта жүктелуде', map: 'LAUTE кеңселері мен қоймаларының картасы' }
};

export function CompanyMap({ items = [], label, lang = 'ru', googleOverview = false }) {
  const w = copy[lang] || copy.ru, id = useId();
  const canvas = useRef(null), map = useRef(null), markers = useRef([]);
  const [selected, setSelected] = useState(null), [ready, setReady] = useState(false), [tileError, setTileError] = useState(false), [zoom, setZoom] = useState(2);
  const active = selected !== null ? items[selected] : null;
  const [international, setInternational] = useState(false);
  const showGoogle = googleOverview && !international;
  const regionalTitle = {ru:'Казахстан и Россия', en:'Kazakhstan and Russia', kz:'Қазақстан және Ресей'}[lang];
  const overviewTitle = showGoogle ? regionalTitle : w.world;
  const embed = 'https://www.google.com/maps/d/embed?mid=1xkL1tzuPhAg5a6tCp9J1hA9I8d9Guxg&ehbc=2E312F';
  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const overview = () => {
    setSelected(null);
    const coords = items.filter(validLocation).map(item => [Number(item.lat), Number(item.lng)]);
    if (map.current && coords.length) map.current.fitBounds(coords, { padding: [60, 60], maxZoom: 6, animate: !reduced() });
  };
  useEffect(() => {
    if (active || showGoogle) return;
    let disposed = false, instance, observer, resize;
    const node = canvas.current;
    setReady(false); setTileError(false);
    const wheel = e => {
      if (!e.ctrlKey || !map.current) return;
      e.preventDefault();
      map.current.setZoomAround(map.current.mouseEventToLatLng(e), Math.max(0, Math.min(18, map.current.getZoom() + (e.deltaY < 0 ? 1 : -1))));
    };
    const init = async () => {
      observer?.disconnect();
      try {
        const module = await import('leaflet');
        if (disposed) return;
        const L = module.default || module;
        instance = L.map(node, { center: [32, 20], zoom: 2, zoomSnap: 0.25, minZoom: 0, maxZoom: 18, maxBounds: [[-85, -180], [85, 180]], maxBoundsViscosity: 1, zoomControl: false, scrollWheelZoom: false, dragging: true, touchZoom: true, keyboard: true, attributionControl: true, worldCopyJump: false, zoomAnimation: !reduced(), fadeAnimation: !reduced(), markerZoomAnimation: !reduced() });
        map.current = instance;
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, noWrap: true, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors', updateWhenIdle: true, keepBuffer: 1 }).on('tileerror', () => { if (!disposed) setTileError(true); }).on('tileload', () => { if (!disposed) setTileError(false); }).addTo(instance);
        markers.current = items.map((item, index) => {
          if (!validLocation(item)) return null;
          const marker = L.marker([Number(item.lat), Number(item.lng)], { title: locationName(item, lang), alt: locationName(item, lang), keyboard: true, icon: L.divIcon({ className: 'company-atlas-pin', html: `<span>${String(index + 1).padStart(2, '0')}</span>`, iconSize: [44, 44], iconAnchor: [22, 22] }) }).addTo(instance).on('click', () => setSelected(index));
          marker.getElement()?.setAttribute('aria-label', locationName(item, lang));
          marker.getElement()?.setAttribute('aria-pressed', 'false');
          return marker;
        });
        const coords = items.filter(validLocation).map(item => [Number(item.lat), Number(item.lng)]);
        if (coords.length) instance.fitBounds(coords, { padding: [60, 60], maxZoom: 6, animate: false });
        // Keep nearby branches individually visible on small screens.
        const separatePins = () => {
          const used = [];
          for (const marker of markers.current) {
            const pin = marker?.getElement()?.firstElementChild;
            if (!pin) continue;
            const { x, y } = instance.latLngToContainerPoint(marker.getLatLng());
            const gap = instance.getZoom() < 5 ? 36 : 46;
            let dx = 0, dy = 0;
            for (let i = 1; i < 160 && used.some(p => Math.hypot(x + dx - p.x, y + dy - p.y) < gap); i++) {
              dx = Math.round(Math.cos(i * 2.4) * gap * Math.sqrt(i / 4));
              dy = Math.round(Math.sin(i * 2.4) * gap * Math.sqrt(i / 4));
            }
            pin.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
            used.push({ x: x + dx, y: y + dy });
          }
        };
        separatePins();
        instance.on('zoomend', () => { if (!disposed) { setZoom(instance.getZoom()); separatePins(); } });
        setZoom(instance.getZoom()); setReady(true);
        node.addEventListener('wheel', wheel, { passive: false });
        resize = new ResizeObserver(() => {
          instance.invalidateSize({ animate: false });
          separatePins();
        }); resize.observe(node);
      } catch { if (!disposed) setTileError(true); }
    };
    observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) init(); }, { rootMargin: '240px' }); observer.observe(node);
    return () => { disposed = true; observer?.disconnect(); resize?.disconnect(); node.removeEventListener('wheel', wheel); instance?.remove(); map.current = null; markers.current = []; };
  }, [items, lang, Boolean(active), showGoogle]);


  return <div className="company-atlas" aria-label={label}>
    <div className="company-atlas-top"><span>{w.index}</span><span>{String(items.length).padStart(2, '0')} / {w.cities}</span></div>
    <div id="company-v2-geography" className="company-atlas-layout"><div className="company-atlas-stage">
      {!active && showGoogle ? <iframe className="company-atlas-map" style={{border:0}}
        loading="lazy" allowFullScreen title={w.map + ' · ' + regionalTitle}
        referrerPolicy="strict-origin-when-cross-origin" src={embed}/>
      : active ? <iframe className="company-atlas-map" style={{border:0}}
        loading="lazy" allowFullScreen title={w.map + ' · ' + locationName(active, lang)}
        referrerPolicy="strict-origin-when-cross-origin"
        src={`https://www.google.com/maps?output=embed&hl=${lang === 'kz' ? 'kk' : lang}&q=${encodeURIComponent(validLocation(active) ? active.lat + ',' + active.lng : addressQuery(active, lang))}&z=${active.desc.includes(' · ') ? 16 : 11}`}/>
        : <>
      <div ref={canvas} className={`company-atlas-map${zoom < 5 ? ' is-overview' : ''}`} role="region" aria-label={w.map} aria-describedby={id + '-hint'} tabIndex={0}/>
      {!ready && !tileError && <p className="company-atlas-loading" role="status">{w.loading}…</p>}
      <div className="company-atlas-controls"><button type="button" aria-label={w.plus} disabled={!ready || zoom >= 18} onClick={() => map.current?.zoomIn(undefined, { animate: !reduced() })}><Plus size={18}/></button><button type="button" aria-label={w.minus} disabled={!ready || zoom <= 0} onClick={() => map.current?.zoomOut(undefined, { animate: !reduced() })}><Minus size={18}/></button></div>
      <div className="company-atlas-map-label" aria-hidden="true">LAUTE<span>GLOBAL / LOCAL</span></div>
      </>}
    </div><aside className="company-atlas-sidebar">
      {googleOverview && items.some(item => !item.closedToVisitors) && (
        <button type="button" className="atlas-switch" onClick={() => {
          setInternational(value => !value);
          setSelected(null);
        }}><Globe2 size={17}/>{showGoogle ? w.world : regionalTitle}</button>
      )}
      <label className="company-atlas-select" htmlFor={id + '-city'}>{w.choose}<select id={id + '-city'} value={selected ?? ''} onChange={e => e.target.value === '' ? overview() : setSelected(Number(e.target.value))}><option value="">{overviewTitle}</option>{items.map((item, index) => <option key={index} value={index}>{locationName(item, lang)}</option>)}</select></label>
      <div className="company-atlas-cities" aria-label={w.cities}><button type="button" className="company-atlas-overview" aria-pressed={!active} onClick={overview}><Globe2 size={17}/><span>{overviewTitle}</span></button>{items.map((item, index) => <button type="button" key={index} aria-pressed={selected === index} onClick={() => setSelected(index)}><span>{String(index + 1).padStart(2, '0')}</span>{locationName(item, lang)}<ArrowUpRight size={13}/></button>)}</div>
      <div className="company-atlas-detail" aria-live="polite">{active ? <><span className="company-atlas-detail-number">{String(selected + 1).padStart(2, '0')} / LAUTE</span><h3>{locationName(active, lang)}</h3><p>{active.desc}</p>{(active.phone || active.email) && <OfficeLinks data={active}/>}{active.closedToVisitors && <p><strong>{noVisitors[lang]}</strong></p>}{!active.desc.includes(' · ') && <p>{w.missing}</p>}<a className="company-atlas-route" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addressQuery(active, lang))}`} target="_blank" rel="noopener noreferrer">{w.route}<ArrowUpRight size={17}/></a></> : <><h3>{w.select}</h3><p>{w.detail}</p></>}</div>
    </aside></div>
    <div className="company-atlas-footer"><p id={id + '-hint'}>{active || showGoogle ? 'Google Maps' : tileError ? w.unavailable : w.hint}</p><a href="https://laute.ltd/company" target="_blank" rel="noopener noreferrer">{w.source} ↗</a></div>{!active?.closedToVisitors && <p className="company-atlas-note">{!active && items.some(item => item.closedToVisitors) ? (showGoogle ? noVisitors[lang] : w.choose) : w.note}</p>}
  </div>;
}
