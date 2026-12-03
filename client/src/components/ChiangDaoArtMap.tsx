import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { Map as MLMap, Marker as MLMarker, StyleSpecification } from 'maplibre-gl';
import { type Property } from '../types';
import { CHIANG_DAO_ATLAS_STAYS, type ChiangDaoZoneId } from '../utils/chiangDaoStays';
import { useSavedStays } from '../hooks/useSavedStays';
import './ChiangDaoArtMap.css';
// MapLibre finds its worker next to its own bundle, which Vite moves; point it at
// the real file so terrain (elevation) tiles can be decoded
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';

interface ChiangDaoArtMapProps {
  properties: Property[];
  loading?: boolean;
}

type ZoneFilterId = 'all' | ChiangDaoZoneId;
type MapLibreModule = typeof import('maplibre-gl');

interface ZoneMeta {
  id: ZoneFilterId;
  label: string;
  camera: { center: [number, number]; zoom: number };
}

const ZONES: ZoneMeta[] = [
  { id: 'all', label: 'All areas', camera: { center: [98.86, 19.37], zoom: 11.2 } },
  { id: 'nalao', label: 'Ban Na Lao Mai', camera: { center: [98.8672, 19.3712], zoom: 14.6 } },
  { id: 'muangkong', label: 'Muang Kong', camera: { center: [98.7095, 19.3832], zoom: 14 } },
  { id: 'maemae', label: 'Ban Mae Mae', camera: { center: [98.8878, 19.3228], zoom: 14.6 } },
  { id: 'tham', label: 'Ban Tham', camera: { center: [98.9272, 19.3925], zoom: 14.2 } },
  { id: 'town', label: 'Town & Riverside', camera: { center: [98.9665, 19.3642], zoom: 14 } },
];

// 3D uses real elevation (Terrarium DEM), exaggerated so Doi Luang Chiang Dao
// (2,175 m) rises off the valley instead of reading as a tilted flat map
const PITCH_3D = 62;
const BEARING_3D = -25;
const TERRAIN = { source: 'terrainDem', exaggeration: 2.2 };
/** where 3D looks from when switched on while zoomed out: across the valley at the peak */
const DOI_LUANG_3D = { center: [98.885, 19.385] as [number, number], zoom: 12.3 };
const DEM_TILES = ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'];

const buildMapStyle = (): StyleSpecification => ({
  version: 8,
  sources: {
    base: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      maxzoom: 19,
      attribution: '© OpenStreetMap contributors',
    },
    terrainDem: { type: 'raster-dem', tiles: DEM_TILES, encoding: 'terrarium', tileSize: 256, maxzoom: 14 },
    hillshadeDem: { type: 'raster-dem', tiles: DEM_TILES, encoding: 'terrarium', tileSize: 256, maxzoom: 14 },
  },
  layers: [
    { id: 'base', type: 'raster', source: 'base' },
    {
      id: 'hillshade',
      type: 'hillshade',
      source: 'hillshadeDem',
      layout: { visibility: 'none' },
      paint: {
        'hillshade-shadow-color': '#28463A',
        'hillshade-highlight-color': '#FFF8EE',
        'hillshade-exaggeration': 0.5,
      },
    },
  ],
  sky: {
    'sky-color': '#DCE9E2',
    'horizon-color': '#F5EFE5',
    'fog-color': '#EEF4EE',
    'sky-horizon-blend': 0.5,
    'horizon-fog-blend': 0.6,
    'fog-ground-blend': 0.2,
  },
});

const inferZone = (prop: Property, index: number): ChiangDaoZoneId => {
  const hay = `${prop.name || ''} ${prop.location || ''} ${prop.district || ''} ${prop.description || ''}`.toLowerCase();
  if (hay.includes('na lao') || hay.includes('นาเลา')) return 'nalao';
  if (hay.includes('muang kong') || hay.includes('เมืองคอง')) return 'muangkong';
  if (hay.includes('mae mae') || hay.includes('แม่แมะ')) return 'maemae';
  if (hay.includes('tham') || hay.includes('ถ้ำ')) return 'tham';
  if (hay.includes('town') || hay.includes('ping') || hay.includes('ปิง')) return 'town';
  const cycle: ChiangDaoZoneId[] = ['tham', 'nalao', 'town', 'maemae', 'muangkong'];
  return cycle[index % cycle.length];
};

const splitName = (fullName: string) => {
  const match = fullName.match(/^([^(]+)\(([^)]+)\)/);
  return match ? { primary: match[1].trim(), secondary: match[2].trim() } : { primary: fullName, secondary: '' };
};

const formatPrice = (prop: Property) =>
  `฿${Number(prop.pricePerNight ?? prop.price_per_night ?? prop.price ?? 0).toLocaleString()}`;

interface MappedStay {
  prop: Property;
  zoneId: ChiangDaoZoneId;
  zoneLabel: string;
  lat: number;
  lng: number;
}

export const ChiangDaoArtMap: React.FC<ChiangDaoArtMapProps> = ({ properties }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { isSaved, toggleSaved } = useSavedStays();
  const [activeZone, setActiveZone] = useState<ZoneFilterId>('all');
  const [is3D, setIs3D] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const getZoneLabel = useCallback((id: ZoneFilterId) => t(`chiangDaoMap.zones.${id}`), [t]);
  const getPriceUnit = useCallback(
    (prop: Property) => (prop.price_type === 'per_person' ? t('chiangDaoMap.perPerson') : t('chiangDaoMap.perNight')),
    [t]
  );

  // MapLibre map
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const mlRef = useRef<MapLibreModule | null>(null);
  const markersRef = useRef<MLMarker[]>([]);
  const [mapReady, setMapReady] = useState(false);

  // ── Data: live Supabase stays + curated Chiang Dao directory ──
  const allStays = useMemo<MappedStay[]>(() => {
    const live = properties.filter(p => {
      const text = `${p.district || ''} ${p.location || ''} ${p.province || ''} ${p.name || ''}`.toLowerCase();
      return text.includes('chiang dao') || text.includes('เชียงดาว') || properties.length <= 6;
    });

    const seen = new Set<string>();
    const combined: MappedStay[] = [];

    live.forEach((p, idx) => {
      seen.add((p.name || '').trim().toLowerCase());
      const zoneId = inferZone(p, idx);
      const zone = ZONES.find(z => z.id === zoneId)!;
      combined.push({
        prop: p,
        zoneId,
        zoneLabel: zone.label,
        lat: Number((p as any).lat) || zone.camera.center[1] + ((idx % 3) - 1) * 0.004,
        lng: Number((p as any).lng) || zone.camera.center[0] + (Math.floor(idx / 3) - 0.5) * 0.004,
      });
    });

    CHIANG_DAO_ATLAS_STAYS.forEach(stay => {
      const key = stay.name.trim().toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      combined.push({
        prop: stay,
        zoneId: stay.zoneId,
        zoneLabel: stay.zoneLabel,
        lat: stay.lat,
        lng: stay.lng,
      });
    });

    return combined;
  }, [properties]);

  const visibleStays = useMemo(() => {
    const byZone = activeZone === 'all' ? allStays : allStays.filter(s => s.zoneId === activeZone);
    const q = searchQuery.trim().toLowerCase();
    if (!q) return byZone;
    return byZone.filter(s => {
      const zoneTh = getZoneLabel(s.zoneId).toLowerCase();
      return (
        s.prop.name.toLowerCase().includes(q) ||
        s.zoneLabel.toLowerCase().includes(q) ||
        zoneTh.includes(q)
      );
    });
  }, [allStays, activeZone, searchQuery, getZoneLabel]);

  const selectedStay = useMemo(() => allStays.find(s => s.prop.id === selectedId) || null, [allStays, selectedId]);
  const activeZoneMeta = ZONES.find(z => z.id === activeZone) || ZONES[0];

  // Close the preview if its stay is filtered out
  useEffect(() => {
    if (selectedId && !visibleStays.some(s => s.prop.id === selectedId)) setSelectedId(null);
  }, [visibleStays, selectedId]);

  // Esc closes the preview
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ── Selection actions (shared by list and pins) ──
  const selectZone = useCallback((zoneId: ZoneFilterId) => setActiveZone(zoneId), []);

  const selectStay = useCallback((stay: MappedStay) => {
    setSelectedId(stay.prop.id);
    mapRef.current?.easeTo({
      center: [stay.lng, stay.lat],
      zoom: Math.max(mapRef.current.getZoom(), 14.2),
      duration: 800,
    });
  }, []);

  // ── 3D map: lazy-load MapLibre only when the map view is shown ──
  useEffect(() => {
    let cancelled = false;
    let map: MLMap | null = null;

    (async () => {
      const ml = await import('maplibre-gl');
      await import('maplibre-gl/dist/maplibre-gl.css');
      if (cancelled || !mapContainerRef.current) return;

      ml.setWorkerUrl(maplibreWorkerUrl);
      mlRef.current = ml;
      const zone = ZONES.find(z => z.id === activeZone) || ZONES[0];
      map = new ml.Map({
        container: mapContainerRef.current,
        style: buildMapStyle(),
        center: zone.camera.center,
        zoom: zone.camera.zoom,
        pitch: 0,
        bearing: 0,
        maxPitch: 70,
        minZoom: 9.5,
        maxZoom: 17,
        attributionControl: { compact: true },
      });

      // Enable smooth mouse-wheel zoom, grab-hand drag pan, and touch pinch gestures
      map.scrollZoom.enable();
      map.dragPan.enable();
      map.touchZoomRotate.enable();
      map.addControl(new ml.NavigationControl({ visualizePitch: true }), 'bottom-right');

      map.on('load', () => {
        if (!cancelled) setMapReady(true);
      });
      map.on('click', () => setSelectedId(null));

      mapRef.current = map;
    })();

    return () => {
      cancelled = true;
      markersRef.current.forEach(m => m.remove());
      markersRef.current = [];
      map?.remove();
      mapRef.current = null;
      setMapReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fly to the chosen area
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    map.flyTo({ center: activeZoneMeta.camera.center, zoom: activeZoneMeta.camera.zoom, duration: 900, essential: true });
  }, [activeZoneMeta, mapReady]);

  // 3D on/off: terrain + hill shading, and tilt toward the mountains
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    if (map.getLayer('hillshade')) {
      map.setLayoutProperty('hillshade', 'visibility', is3D ? 'visible' : 'none');
    }
    map.setTerrain(is3D ? TERRAIN : null);
    const zoomedOut = map.getZoom() < 12;
    map.easeTo({
      pitch: is3D ? PITCH_3D : 0,
      bearing: is3D ? BEARING_3D : 0,
      ...(is3D && zoomedOut ? DOI_LUANG_3D : {}),
      duration: 1200,
    });
  }, [is3D, mapReady]);

  // Agoda-style price pins: always visible so users can scan prices & locations immediately
  useEffect(() => {
    const map = mapRef.current;
    const ml = mlRef.current;
    if (!map || !ml || !mapReady) return;

    markersRef.current.forEach(m => m.remove());
    markersRef.current = [];

    visibleStays.forEach(stay => {
      const isActive = stay.prop.id === selectedId;
      const isHovered = stay.prop.id === hoveredId;
      const { primary } = splitName(stay.prop.name);
      const el = document.createElement('button');
      el.type = 'button';
      el.className = `cd-pin cd-map-pin${isActive ? ' is-active' : ''}${isHovered ? ' is-hovered' : ''}`;
      el.setAttribute('aria-label', `${primary}, ${formatPrice(stay.prop)}`);

      if (isActive || isHovered) {
        el.style.zIndex = '20';
        const tip = document.createElement('span');
        tip.className = 'cd-pin-tip';
        const hasRealRating = Number(stay.prop.reviews || 0) > 0 && Number(stay.prop.rating || 0) > 0;
        tip.textContent = hasRealRating
          ? `${primary} · ★ ${Number(stay.prop.rating).toFixed(1)}`
          : primary;
        el.appendChild(tip);
      }

      const priceNode = document.createElement('span');
      priceNode.textContent = formatPrice(stay.prop);
      el.appendChild(priceNode);

      el.addEventListener('mouseenter', () => setHoveredId(stay.prop.id));
      el.addEventListener('mouseleave', () => setHoveredId(prev => (prev === stay.prop.id ? null : prev)));
      el.addEventListener('click', e => {
        e.stopPropagation();
        selectStay(stay);
      });
      markersRef.current.push(new ml.Marker({ element: el, anchor: 'bottom' }).setLngLat([stay.lng, stay.lat]).addTo(map));
    });
  }, [mapReady, visibleStays, selectedId, hoveredId, selectStay]);

  return (
    <section className="cd-map-section" aria-label={`${t('chiangDaoMap.titlePrefix')} ${t('chiangDaoMap.titlePlace')}`}>
      <div className="container">
        <div className="cd-map-header">
          <h2 className="section-heading">
            {t('chiangDaoMap.titlePrefix')} <em>{t('chiangDaoMap.titlePlace')}</em>
          </h2>
          <p className="section-subheading">{t('chiangDaoMap.subtitle')}</p>
        </div>

        <div className="cd-zone-chips" role="tablist" aria-label={t('chiangDaoMap.areasLabel')}>
          {ZONES.map(zone => (
            <button
              key={zone.id}
              type="button"
              role="tab"
              aria-selected={activeZone === zone.id}
              className={`cd-zone-chip ${activeZone === zone.id ? 'active' : ''}`}
              onClick={() => selectZone(zone.id)}
            >
              {getZoneLabel(zone.id)}
            </button>
          ))}
        </div>

        <div className="cd-map-layout">
          {/* ── Left: map ── */}
          <div className="cd-map-stage">
            <div className="cd-map-controls">
              <button
                type="button"
                className={`cd-toggle ${is3D ? 'active' : ''}`}
                aria-pressed={is3D}
                onClick={() => setIs3D(v => !v)}
              >
                {t('chiangDaoMap.mode3D')}
              </button>
            </div>

            <div ref={mapContainerRef} className="cd-map-canvas" />

            {/* ── Preview card: appears only after the user picks a stay ── */}
            {selectedStay && (
              <div className="cd-preview" role="dialog" aria-label={splitName(selectedStay.prop.name).primary}>
                <button type="button" className="cd-preview-close" onClick={() => setSelectedId(null)} aria-label={t('chiangDaoMap.close')}>
                  ×
                </button>
                <img src={selectedStay.prop.imageUrl || '/doiluangbg.jpg'} alt="" />
                <div className="cd-preview-body">
                  <span className="cd-preview-meta">
                    {getZoneLabel(selectedStay.zoneId)}
                    {Number(selectedStay.prop.reviews || 0) > 0 && Number(selectedStay.prop.rating || 0) > 0
                      ? ` · ★ ${Number(selectedStay.prop.rating).toFixed(1)}`
                      : ''}
                  </span>
                  <h3>{splitName(selectedStay.prop.name).primary}</h3>
                  <span className="cd-preview-price">
                    {formatPrice(selectedStay.prop)} <em>/ {getPriceUnit(selectedStay.prop)}</em>
                  </span>
                  <div className="cd-preview-actions">
                    <button type="button" className="cd-btn-primary" onClick={() => navigate(`/hotels/${selectedStay.prop.id}`)}>
                      {t('chiangDaoMap.viewStay')}
                    </button>
                    <a
                      className="cd-btn-secondary"
                      href={`https://www.google.com/maps/search/?api=1&query=${selectedStay.lat},${selectedStay.lng}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {t('chiangDaoMap.directions')}
                    </a>
                    <button
                      type="button"
                      className="cd-btn-secondary"
                      onClick={() => toggleSaved(selectedStay.prop.id)}
                      aria-label={t('airbnbCard.saveFavorite')}
                      aria-pressed={isSaved(selectedStay.prop.id)}
                      style={{ flex: '0 0 auto', padding: '8px 10px', color: isSaved(selectedStay.prop.id) ? '#C2704E' : '#2C4C3B' }}
                    >
                      <svg viewBox="0 0 24 24" width="15" height="15" fill={isSaved(selectedStay.prop.id) ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2">
                        <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
                      </svg>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* ── Right: Agoda-style stay list with search ── */}
          <aside className="cd-list" aria-label={t('chiangDaoMap.areasLabel')}>
            <div className="cd-list-head">
              <span>
                {t('chiangDaoMap.staysInArea', { count: visibleStays.length, area: getZoneLabel(activeZoneMeta.id) })}
              </span>
              <button type="button" onClick={() => navigate('/hotels?q=Chiang%20Dao')}>
                {t('chiangDaoMap.seeAll')}
              </button>
            </div>

            <div className="cd-list-search">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                <circle cx="11" cy="11" r="7.5" />
                <path d="M20 20l-3.5-3.5" strokeLinecap="round" />
              </svg>
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder={t('chiangDaoMap.searchPlaceholder')}
                aria-label={t('chiangDaoMap.searchPlaceholder')}
              />
              {searchQuery && (
                <button type="button" onClick={() => setSearchQuery('')} aria-label={t('chiangDaoMap.close')}>
                  ×
                </button>
              )}
            </div>

            <ul className="cd-list-items">
              {visibleStays.map(stay => {
                const { primary } = splitName(stay.prop.name);
                const isActive = stay.prop.id === selectedId;
                return (
                  <li key={stay.prop.id}>
                    <button
                      type="button"
                      className={`cd-list-card ${isActive ? 'active' : ''}`}
                      onClick={() => selectStay(stay)}
                      onMouseEnter={() => setHoveredId(stay.prop.id)}
                      onMouseLeave={() => setHoveredId(null)}
                      onFocus={() => setHoveredId(stay.prop.id)}
                      onBlur={() => setHoveredId(null)}
                    >
                      <img src={stay.prop.imageUrl || '/doiluangbg.jpg'} alt="" loading="lazy" />
                      <span className="cd-list-info">
                        <strong>{primary}</strong>
                        <span className="cd-list-meta">
                          {getZoneLabel(stay.zoneId)}
                          {Number(stay.prop.reviews || 0) > 0 && Number(stay.prop.rating || 0) > 0
                            ? ` · ★ ${Number(stay.prop.rating).toFixed(1)}`
                            : ''}
                        </span>
                        <span className="cd-list-price">
                          {formatPrice(stay.prop)} <em>/ {getPriceUnit(stay.prop)}</em>
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </aside>
        </div>
      </div>
    </section>
  );
};

export default ChiangDaoArtMap;
