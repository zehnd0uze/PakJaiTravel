import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Map as MLMap, Marker as MLMarker } from 'maplibre-gl';
import { loadMapLibre, osmRasterStyle } from '../utils/maplibre';
import './NearbyPlaces.css';

/**
 * The stay on a map with what's around it: food, temples, nature and the
 * everyday essentials. Places come from a bundled OpenStreetMap snapshot of
 * the Chiang Dao area (public/data/chiangdao-places.json, refreshed with
 * scripts/build-nearby-places.py), so this never waits on a third-party API.
 */
type Category = 'food' | 'temple' | 'nature' | 'essentials';
type Filter = 'all' | Category;

interface Place {
  id: string;
  category: Category;
  kind: string;
  nameTh: string;
  nameEn: string;
  lat: number;
  lng: number;
  km: number;
}

interface PlacesFile {
  source: string;
  fetched: string;
  places: [string, Category, string, string, string, number, number][];
}

const RADIUS_KM = 8;
const MAX_SHOWN = 12;
const CATEGORIES: Category[] = ['food', 'temple', 'nature', 'essentials'];

let dataPromise: Promise<PlacesFile> | null = null;
const loadPlaces = () => {
  if (!dataPromise) {
    dataPromise = fetch('/data/chiangdao-places.json').then(r => {
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    });
    dataPromise.catch(() => (dataPromise = null)); // allow a retry
  }
  return dataPromise;
};

/** straight-line distance in km */
const haversineKm = (aLat: number, aLng: number, bLat: number, bLng: number) => {
  const R = 6371;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLng = ((bLng - aLng) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((aLat * Math.PI) / 180) * Math.cos((bLat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
};

const CategoryIcon: React.FC<{ category: Category; size?: number }> = ({ category, size = 16 }) => {
  const common = { viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
  switch (category) {
    case 'food':
      return <svg {...common}><path d="M5 11h12a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4zM17 12h1.5a2 2 0 0 0 0-4H17M8 4v3M11 4v3M14 4v3M6 19h10" /></svg>;
    case 'temple':
      return <svg {...common}><path d="M12 3l3 4H9l3-4zM7 7h10l-1 4H8L7 7zM5 21V11h14v10M10 21v-5h4v5" /></svg>;
    case 'nature':
      return <svg {...common}><path d="M3 19l6-10 4 6 2-3 6 7H3z" /></svg>;
    default:
      return <svg {...common}><path d="M4 9l2-5h12l2 5M4 9h16M4 9v11h16V9M9 20v-6h6v6" /></svg>;
  }
};

interface NearbyPlacesProps {
  lat: number;
  lng: number;
  stayName: string;
}

export const NearbyPlaces: React.FC<NearbyPlacesProps> = ({ lat, lng, stayName }) => {
  const { t, i18n } = useTranslation();
  const isTh = i18n.language.startsWith('th');
  const rootRef = useRef<HTMLDivElement>(null);
  const mapEl = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const markersRef = useRef<Map<string, MLMarker>>(new Map());
  const listRef = useRef<HTMLUListElement>(null);

  const [inView, setInView] = useState(false);
  const [file, setFile] = useState<PlacesFile | null>(null);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [activeId, setActiveId] = useState<string | null>(null);
  const [mapReady, setMapReady] = useState(false);

  // only load the data and the map when the section comes near the screen
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    if (!('IntersectionObserver' in window)) {
      setInView(true);
      return;
    }
    const io = new IntersectionObserver(([entry]) => entry.isIntersecting && setInView(true), { rootMargin: '300px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!inView || file) return;
    let cancelled = false;
    setFailed(false);
    loadPlaces()
      .then(data => !cancelled && setFile(data))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [inView, file]);

  const nearby = useMemo<Place[]>(() => {
    if (!file) return [];
    return file.places
      .map(([id, category, kind, nameTh, nameEn, pLat, pLng]) => ({
        id, category, kind, nameTh, nameEn, lat: pLat, lng: pLng,
        km: haversineKm(lat, lng, pLat, pLng),
      }))
      .filter(p => p.km <= RADIUS_KM && p.km > 0.02) // skip the stay itself if it's in OSM
      .sort((a, b) => a.km - b.km);
  }, [file, lat, lng]);

  const counts = useMemo(() => {
    const c: Record<Category, number> = { food: 0, temple: 0, nature: 0, essentials: 0 };
    nearby.forEach(p => c[p.category]++);
    return c;
  }, [nearby]);

  const shown = useMemo(
    () => (filter === 'all' ? nearby : nearby.filter(p => p.category === filter)).slice(0, MAX_SHOWN),
    [nearby, filter]
  );

  const nameOf = (p: Place) => (isTh ? p.nameTh : p.nameEn);
  const formatKm = (km: number) =>
    km < 1 ? t('nearby.meters', { n: Math.round(km * 100) * 10 }) : t('nearby.km', { n: km.toFixed(1) });

  // ── map ──
  useEffect(() => {
    if (!inView || !mapEl.current) return;
    let cancelled = false;
    let map: MLMap | null = null;

    loadMapLibre().then(ml => {
      if (cancelled || !mapEl.current) return;
      map = new ml.Map({
        container: mapEl.current,
        style: osmRasterStyle(),
        center: [lng, lat],
        zoom: 13,
        attributionControl: { compact: true },
        cooperativeGestures: true, // page scroll isn't hijacked by the map
      });
      map.addControl(new ml.NavigationControl({ showCompass: false }), 'top-right');

      const home = document.createElement('div');
      home.className = 'nb-home-pin';
      home.setAttribute('aria-label', stayName);
      home.innerHTML =
        '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11l9-7 9 7M5 10v10h14V10"/></svg>';
      new ml.Marker({ element: home, anchor: 'center' }).setLngLat([lng, lat]).addTo(map);

      map.on('load', () => !cancelled && setMapReady(true));
      mapRef.current = map;
    });

    return () => {
      cancelled = true;
      markersRef.current.forEach(m => m.remove());
      markersRef.current.clear();
      map?.remove();
      mapRef.current = null;
      setMapReady(false);
    };
  }, [inView, lat, lng, stayName]);

  // place markers for what's listed, and frame them with the stay
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    let cancelled = false;

    loadMapLibre().then(ml => {
      if (cancelled) return;
      markersRef.current.forEach(m => m.remove());
      markersRef.current.clear();

      shown.forEach(p => {
        const el = document.createElement('button');
        el.type = 'button';
        el.className = `nb-pin cat-${p.category}`;
        el.setAttribute('aria-label', `${nameOf(p)}, ${formatKm(p.km)}`);
        el.addEventListener('click', e => {
          e.stopPropagation();
          setActiveId(p.id);
          listRef.current?.querySelector(`[data-id="${p.id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        });
        el.addEventListener('mouseenter', () => setActiveId(p.id));
        markersRef.current.set(p.id, new ml.Marker({ element: el, anchor: 'center' }).setLngLat([p.lng, p.lat]).addTo(map));
      });

      if (shown.length > 0) {
        const bounds = new ml.LngLatBounds([lng, lat], [lng, lat]);
        shown.forEach(p => bounds.extend([p.lng, p.lat]));
        map.fitBounds(bounds, { padding: 48, maxZoom: 15, duration: 600 });
      } else {
        map.easeTo({ center: [lng, lat], zoom: 13, duration: 600 });
      }
    });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, mapReady, isTh]);

  // highlight the active place's pin
  useEffect(() => {
    markersRef.current.forEach((m, id) => m.getElement().classList.toggle('is-active', id === activeId));
  }, [activeId, shown]);

  const directionsUrl = (p: Place) =>
    `https://www.google.com/maps/dir/?api=1&origin=${lat},${lng}&destination=${p.lat},${p.lng}`;

  return (
    <div className="nearby" ref={rootRef}>
      <div className="nb-head">
        <h3>{t('nearby.title')}</h3>
        {file && nearby.length > 0 && (
          <div className="nb-filters" role="group" aria-label={t('nearby.filterLabel')}>
            <button type="button" className={filter === 'all' ? 'active' : ''} aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
              {t('nearby.all')}
            </button>
            {CATEGORIES.filter(c => counts[c] > 0).map(c => (
              <button key={c} type="button" className={filter === c ? 'active' : ''} aria-pressed={filter === c} onClick={() => setFilter(c)}>
                <CategoryIcon category={c} size={14} />
                {t(`nearby.cat.${c}`)}
                <span className="nb-count">{counts[c]}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="nb-body">
        <div className="nb-map" ref={mapEl} role="region" aria-label={t('nearby.mapLabel', { stay: stayName })} />

        <div className="nb-list-wrap">
          {failed ? (
            <div className="nb-empty">
              <p>{t('nearby.loadError')}</p>
              <button type="button" className="nb-retry" onClick={() => { setFailed(false); setFile(null); setInView(false); requestAnimationFrame(() => setInView(true)); }}>
                {t('nearby.retry')}
              </button>
            </div>
          ) : !file ? (
            <ul className="nb-list" aria-busy="true">
              {[0, 1, 2, 3].map(i => <li key={i} className="nb-skeleton" />)}
            </ul>
          ) : nearby.length === 0 ? (
            <div className="nb-empty"><p>{t('nearby.none')}</p></div>
          ) : (
            <ul className="nb-list" ref={listRef}>
              {shown.map(p => (
                <li
                  key={p.id}
                  data-id={p.id}
                  className={`nb-item${activeId === p.id ? ' is-active' : ''}`}
                  onMouseEnter={() => setActiveId(p.id)}
                  onMouseLeave={() => setActiveId(prev => (prev === p.id ? null : prev))}
                >
                  <span className={`nb-icon cat-${p.category}`}><CategoryIcon category={p.category} /></span>
                  <span className="nb-text">
                    <strong>{nameOf(p)}</strong>
                    <span>{t(`nearby.kind.${p.kind}`, { defaultValue: t(`nearby.cat.${p.category}`) })} · {formatKm(p.km)}</span>
                  </span>
                  <a
                    className="nb-go"
                    href={directionsUrl(p)}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={t('nearby.directionsTo', { place: nameOf(p) })}
                    onFocus={() => setActiveId(p.id)}
                  >
                    {t('nearby.directions')}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <p className="nb-note">
        {t('nearby.note')} {file && t('nearby.source', { date: file.fetched })}
      </p>
    </div>
  );
};

export default NearbyPlaces;
