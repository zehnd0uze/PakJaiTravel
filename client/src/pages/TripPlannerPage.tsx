import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useSavedStays } from '../hooks/useSavedStays';
import { useStayDetails, type StaySummary } from '../hooks/useStayDetails';
import {
  useTrip,
  emptyTrip,
  encodeTrip,
  decodeTrip,
  isTripEmpty,
  MAX_DAYS,
  MAX_PLACES_PER_DAY,
  type Trip,
  type TripDay,
} from '../hooks/useTrip';
import { CHIANG_DAO_PLACES, PLACE_BY_ID, type ChiangDaoPlace, type PlaceCategory } from '../utils/chiangDaoPlaces';
import { SelectMenu } from '../components/SelectMenu';
import { PlacePoster } from '../components/PlacePoster';
import { EmptyArt } from '../components/EmptyArt';
import './TripPlannerPage.css';

const TUESDAY_MARKET = 'tuesday-market';

/** "2026-12-14" + 2 days → local Date */
const dayDate = (start: string | null, offset: number) => {
  if (!start) return null;
  const [y, m, d] = start.split('-').map(Number);
  return new Date(y, m - 1, d + offset);
};

/** One link that opens the day's stops, then the night's stay, as a Google Maps route */
const mapsUrlFor = (places: ChiangDaoPlace[], stay: StaySummary | null) => {
  const points = places.map(p => p.mapsQuery);
  if (stay) points.push(stay.lat && stay.lng ? `${stay.lat},${stay.lng}` : `${stay.name} Chiang Dao`);
  if (points.length === 0) return null;
  if (points.length === 1) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(points[0])}`;
  }
  const destination = points[points.length - 1];
  const waypoints = points.slice(0, -1).join('|');
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}&waypoints=${encodeURIComponent(waypoints)}&travelmode=driving`;
};

const CategoryIcon: React.FC<{ category: PlaceCategory }> = ({ category }) => {
  const common = { viewBox: '0 0 24 24', width: 16, height: 16, fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
  switch (category) {
    case 'nature':
      return <svg {...common}><path d="M3 19l6-10 4 6 2-3 6 7H3z" /></svg>;
    case 'temple':
      return <svg {...common}><path d="M12 3l3 4H9l3-4zM7 7h10l-1 4H8L7 7zM5 21V11h14v10M10 21v-5h4v5" /></svg>;
    case 'village':
      return <svg {...common}><path d="M3 11l5-5 5 5M5 9v10h6v-6h-2M13 19h6V12l-3-3" /></svg>;
    default:
      return <svg {...common}><path d="M4 9l2-5h12l2 5M4 9h16M4 9v11h16V9M9 20v-6h6v6" /></svg>;
  }
};

interface DayCardProps {
  index: number;
  day: TripDay;
  date: Date | null;
  lang: 'th' | 'en';
  stayOptions: StaySummary[];
  stay: StaySummary | null;
  readOnly: boolean;
  canRemove: boolean;
  onChange: (next: TripDay) => void;
  onRemove: () => void;
}

const DayCard: React.FC<DayCardProps> = ({ index, day, date, lang, stayOptions, stay, readOnly, canRemove, onChange, onRemove }) => {
  const { t, i18n } = useTranslation();
  const [adding, setAdding] = useState(false);
  const places = day.placeIds.map(id => PLACE_BY_ID.get(id)!).filter(Boolean);
  const remaining = CHIANG_DAO_PLACES.filter(p => !day.placeIds.includes(p.id));
  const isTuesday = date?.getDay() === 2;
  const full = day.placeIds.length >= MAX_PLACES_PER_DAY;
  const mapsUrl = mapsUrlFor(places, stay);

  // motion: a new stop pops in, and stops slide to their new place when reordered
  const [justAdded, setJustAdded] = useState<string | null>(null);
  const stopEls = useRef(new Map<string, HTMLLIElement>());
  const flipFrom = useRef<Map<string, number> | null>(null);

  useLayoutEffect(() => {
    const from = flipFrom.current;
    flipFrom.current = null;
    if (!from || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    stopEls.current.forEach((el, id) => {
      const before = from.get(id);
      if (before === undefined) return;
      const dy = before - el.getBoundingClientRect().top;
      if (Math.abs(dy) < 1) return;
      el.animate([{ translate: `0 ${dy}px` }, { translate: '0 0' }], {
        duration: 360,
        easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
      });
    });
  }, [day.placeIds]);

  const move = (from: number, to: number) => {
    if (to < 0 || to >= day.placeIds.length) return;
    flipFrom.current = new Map([...stopEls.current].map(([id, el]) => [id, el.getBoundingClientRect().top]));
    const ids = [...day.placeIds];
    const [item] = ids.splice(from, 1);
    ids.splice(to, 0, item);
    onChange({ ...day, placeIds: ids });
  };

  const add = (id: string) => {
    if (full || day.placeIds.includes(id)) return;
    setJustAdded(id);
    onChange({ ...day, placeIds: [...day.placeIds, id] });
  };

  const dateLabel = date
    ? date.toLocaleDateString(i18n.language.startsWith('th') ? 'th-TH' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'short' })
    : null;

  return (
    <article className="trip-day" aria-labelledby={`trip-day-${index}`}>
      <header className="trip-day-head">
        <span className="trip-day-num" aria-hidden="true">{index + 1}</span>
        <div className="trip-day-title">
          <h2 id={`trip-day-${index}`}>{t('trip.day', { n: index + 1 })}</h2>
          {dateLabel && <span>{dateLabel}</span>}
        </div>
        {!readOnly && canRemove && (
          <button type="button" className="trip-icon-btn" onClick={onRemove} aria-label={t('trip.removeDay', { n: index + 1 })}>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12" /></svg>
          </button>
        )}
      </header>

      {places.length === 0 ? (
        <div className="trip-day-empty">
          <EmptyArt name="empty-trip" size="sm" />
          <p>{readOnly ? t('trip.noPlacesShared') : t('trip.noPlaces')}</p>
        </div>
      ) : (
        <ol className="trip-stops">
          {places.map((place, i) => (
            <li
              key={place.id}
              ref={el => {
                if (el) stopEls.current.set(place.id, el);
                else stopEls.current.delete(place.id);
              }}
              className={`trip-stop${justAdded === place.id ? ' is-new' : ''}`}
              onAnimationEnd={e => {
                if (e.target === e.currentTarget && justAdded === place.id) setJustAdded(null);
              }}
            >
              <span className="trip-stop-poster"><PlacePoster placeId={place.id} /></span>
              <div className="trip-stop-body">
                <strong>{place.name[lang]}</strong>
                <span>{place.blurb[lang]}</span>
                {place.onlyOnWeekday === 2 && (
                  <em className={isTuesday ? 'is-ok' : 'is-warn'}>
                    {date ? (isTuesday ? t('trip.marketToday') : t('trip.marketNotToday')) : t('trip.marketTuesdays')}
                  </em>
                )}
              </div>
              {!readOnly && (
                <div className="trip-stop-actions">
                  <button type="button" className="trip-icon-btn" onClick={() => move(i, i - 1)} disabled={i === 0} aria-label={t('trip.moveUp', { place: place.name[lang] })}>
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 15l6-6 6 6" /></svg>
                  </button>
                  <button type="button" className="trip-icon-btn" onClick={() => move(i, i + 1)} disabled={i === places.length - 1} aria-label={t('trip.moveDown', { place: place.name[lang] })}>
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
                  </button>
                  <button type="button" className="trip-icon-btn" onClick={() => onChange({ ...day, placeIds: day.placeIds.filter(id => id !== place.id) })} aria-label={t('trip.removePlace', { place: place.name[lang] })}>
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12" /></svg>
                  </button>
                </div>
              )}
            </li>
          ))}
        </ol>
      )}

      {!readOnly && isTuesday && !day.placeIds.includes(TUESDAY_MARKET) && !full && (
        <button type="button" className="trip-nudge" onClick={() => add(TUESDAY_MARKET)}>
          {t('trip.tuesdayNudge')}
        </button>
      )}

      {!readOnly && !full && remaining.length > 0 && (
        <div className="trip-add">
          <button type="button" className="trip-add-toggle" aria-expanded={adding} onClick={() => setAdding(v => !v)}>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
            {t('trip.addPlace')}
          </button>
          {adding && (
            <ul className="trip-add-list">
              {remaining.map(place => (
                <li key={place.id}>
                  <button type="button" className="trip-pick" onClick={() => add(place.id)}>
                    <PlacePoster placeId={place.id} className="trip-pick-poster" />
                    <span className="trip-pick-name">
                      <CategoryIcon category={place.category} />
                      {place.name[lang]}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="trip-night">
        <span className="trip-night-label">{t('trip.sleepAt')}</span>
        {readOnly ? (
          <span className="trip-night-value">{stay ? stay.name : t('trip.notDecided')}</span>
        ) : stayOptions.length > 0 ? (
          <SelectMenu
            className="trip-night-select"
            ariaLabel={t('trip.sleepAtDay', { n: index + 1 })}
            value={day.stayId || ''}
            options={[{ value: '', label: t('trip.notDecided') }, ...stayOptions.map(s => ({ value: s.id, label: s.name }))]}
            onChange={v => onChange({ ...day, stayId: v || null })}
          />
        ) : (
          <span className="trip-night-value is-muted">
            {t('trip.saveStaysFirst')} <Link to="/hotels">{t('trip.browseStays')}</Link>
          </span>
        )}
      </div>

      {stay && (
        <Link to={`/hotels/${stay.id}`} className="trip-stay">
          <img src={stay.imageUrl} alt="" loading="lazy" />
          <span>
            <strong>{stay.name}</strong>
            <em>
              ฿{stay.pricePerNight.toLocaleString()} {stay.priceType === 'per_person' ? t('common.perPerson') : t('common.perNight')}
            </em>
          </span>
        </Link>
      )}

      {mapsUrl && (
        <a className="trip-maps-link" href={mapsUrl} target="_blank" rel="noopener noreferrer">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14" /></svg>
          {t('trip.openRoute')}
        </a>
      )}
    </article>
  );
};

export const TripPlannerPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const lang: 'th' | 'en' = i18n.language.startsWith('th') ? 'th' : 'en';
  const [params, setParams] = useSearchParams();
  const { trip: myTrip, setTrip, isEmpty } = useTrip();
  const { savedIds } = useSavedStays();
  const [copied, setCopied] = useState(false);

  // a shared plan arrives as ?plan=…; it is shown read-only until the visitor keeps it
  const sharedCode = params.get('plan');
  const sharedTrip = useMemo(() => (sharedCode ? decodeTrip(sharedCode) : null), [sharedCode]);
  const viewing: Trip = sharedTrip || myTrip;
  const readOnly = !!sharedTrip;

  const tripStayIds = viewing.days.map(d => d.stayId).filter((id): id is string => !!id);
  const lookupIds = useMemo(
    () => Array.from(new Set([...savedIds, ...tripStayIds])),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [savedIds.join(','), tripStayIds.join(',')]
  );
  const { stays } = useStayDetails(lookupIds);
  const stayById = useMemo(() => new Map(stays.map(s => [s.id, s])), [stays]);
  // the picker offers saved stays plus any stay already in this trip
  const savedStays = stays.filter(s => savedIds.includes(s.id));

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const updateDay = (i: number, next: TripDay) =>
    setTrip(prev => ({ ...prev, days: prev.days.map((d, j) => (j === i ? next : d)) }));

  const shareUrl = `${window.location.origin}/trip?plan=${encodeTrip(viewing)}`;
  const shareText = `${t('trip.shareText')} ${shareUrl}`;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
    } catch {
      window.prompt(t('trip.copyFallback'), shareUrl);
    }
  };

  const keepShared = () => {
    if (!sharedTrip) return;
    if (!isEmpty && !window.confirm(t('trip.replaceConfirm'))) return;
    setTrip(sharedTrip);
    setParams({}, { replace: true });
  };

  const placesPlanned = viewing.days.reduce((n, d) => n + d.placeIds.length, 0);
  const nightsPlanned = viewing.days.filter(d => d.stayId).length;

  return (
    <div className="trip-page animate-fade-in">
      <div className="container trip-shell">
        <header className="trip-header">
          <h1>{readOnly ? t('trip.sharedTitle') : t('trip.title')}</h1>
          <p>{readOnly ? t('trip.sharedSubtitle') : t('trip.subtitle')}</p>
        </header>

        {sharedCode && !sharedTrip && (
          <div className="trip-banner is-warn" role="alert">{t('trip.badLink')}</div>
        )}

        {readOnly && (
          <div className="trip-banner">
            <span>{t('trip.sharedBanner')}</span>
            <div className="trip-banner-actions">
              <button type="button" className="trip-btn trip-btn-primary" onClick={keepShared}>{t('trip.keepShared')}</button>
              <button type="button" className="trip-btn" onClick={() => setParams({}, { replace: true })}>{t('trip.backToMine')}</button>
            </div>
          </div>
        )}

        <div className="trip-layout">
          <section className="trip-days" aria-label={t('trip.daysLabel')}>
            {!readOnly && (
              <div className="trip-toolbar">
                <label className="trip-date">
                  <span>{t('trip.startDate')}</span>
                  <input
                    type="date"
                    value={myTrip.startDate || ''}
                    onChange={e => setTrip(prev => ({ ...prev, startDate: e.target.value || null }))}
                  />
                </label>
                <span className="trip-toolbar-count">{t('trip.dayCount', { count: myTrip.days.length })}</span>
              </div>
            )}

            {viewing.days.map((day, i) => (
              <DayCard
                key={i}
                index={i}
                day={day}
                date={dayDate(viewing.startDate, i)}
                lang={lang}
                stayOptions={stays}
                stay={day.stayId ? stayById.get(day.stayId) || null : null}
                readOnly={readOnly}
                canRemove={viewing.days.length > 1}
                onChange={next => updateDay(i, next)}
                onRemove={() => setTrip(prev => ({ ...prev, days: prev.days.filter((_, j) => j !== i) }))}
              />
            ))}

            {!readOnly && myTrip.days.length < MAX_DAYS && (
              <button
                type="button"
                className="trip-add-day"
                onClick={() => setTrip(prev => ({ ...prev, days: [...prev.days, { placeIds: [], stayId: null }] }))}
              >
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
                {t('trip.addDay')}
              </button>
            )}
          </section>

          <aside className="trip-side">
            <div className="trip-summary">
              <h2>{t('trip.summaryTitle')}</h2>
              <dl>
                <div><dt>{t('trip.summaryDays')}</dt><dd>{viewing.days.length}</dd></div>
                <div><dt>{t('trip.summaryPlaces')}</dt><dd>{placesPlanned}</dd></div>
                <div><dt>{t('trip.summaryNights')}</dt><dd>{nightsPlanned}</dd></div>
              </dl>

              {!isTripEmpty(viewing) && (
                <div className="trip-share">
                  <button type="button" className="trip-btn trip-btn-primary" onClick={copyLink}>
                    {copied ? t('trip.copied') : t('trip.copyLink')}
                  </button>
                  <a
                    className="trip-btn trip-btn-line"
                    href={`https://line.me/R/msg/text/?${encodeURIComponent(shareText)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {t('trip.shareLine')}
                  </a>
                </div>
              )}

              {!readOnly && !isEmpty && (
                <button
                  type="button"
                  className="trip-clear"
                  onClick={() => window.confirm(t('trip.clearConfirm')) && setTrip(emptyTrip())}
                >
                  {t('trip.clear')}
                </button>
              )}
            </div>

            {!readOnly && savedStays.length === 0 && (
              <div className="trip-tip">
                <p>{t('trip.tipNoSaved')}</p>
                <button type="button" className="trip-btn" onClick={() => navigate('/hotels')}>{t('trip.browseStays')}</button>
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
};

export default TripPlannerPage;
