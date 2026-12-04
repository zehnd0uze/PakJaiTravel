import { useCallback, useEffect, useRef, useState } from 'react';
import { PLACE_BY_ID } from '../utils/chiangDaoPlaces';

/**
 * The trip plan: a start date and a list of days, each with the places to
 * visit (in order) and the stay to sleep at. Kept in this browser, like saved
 * stays, and shareable as a link that carries the whole plan.
 */
export interface TripDay {
  placeIds: string[];
  stayId: string | null;
}

export interface Trip {
  startDate: string | null; // YYYY-MM-DD
  days: TripDay[];
}

export const MAX_DAYS = 14;
export const MAX_PLACES_PER_DAY = 12;

const STORAGE_KEY = 'pakjai_trip';
const SYNC_EVENT = 'pakjai-trip-changed';
const STAY_ID = /^[A-Za-z0-9_-]{1,64}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const emptyTrip = (): Trip => ({ startDate: null, days: [{ placeIds: [], stayId: null }] });

/** Accepts only known places and well-formed ids, so a shared link can't inject anything */
export const sanitizeTrip = (raw: unknown): Trip | null => {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as { startDate?: unknown; days?: unknown };
  if (!Array.isArray(r.days) || r.days.length === 0) return null;

  const days: TripDay[] = r.days.slice(0, MAX_DAYS).map(d => {
    const day = (d && typeof d === 'object' ? d : {}) as { placeIds?: unknown; stayId?: unknown };
    const placeIds = Array.isArray(day.placeIds)
      ? Array.from(new Set(day.placeIds.filter((id): id is string => typeof id === 'string' && PLACE_BY_ID.has(id)))).slice(0, MAX_PLACES_PER_DAY)
      : [];
    const stayId = typeof day.stayId === 'string' && STAY_ID.test(day.stayId) ? day.stayId : null;
    return { placeIds, stayId };
  });

  const startDate = typeof r.startDate === 'string' && DATE.test(r.startDate) ? r.startDate : null;
  return { startDate, days };
};

export const isTripEmpty = (trip: Trip) => trip.days.every(d => d.placeIds.length === 0 && !d.stayId);

const readTrip = (): Trip => {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return (raw && sanitizeTrip(JSON.parse(raw))) || emptyTrip();
  } catch {
    return emptyTrip();
  }
};

const writeTrip = (trip: Trip) => {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(trip));
  } catch {
    // storage full or blocked: the plan still works for this visit
  }
  window.dispatchEvent(new CustomEvent(SYNC_EVENT, { detail: trip }));
};

// ── Share links: the plan travels in the URL as compact base64url JSON ──
const toBase64Url = (text: string) => {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  bytes.forEach(b => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const fromBase64Url = (code: string) => {
  const b64 = code.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0)));
};

export const encodeTrip = (trip: Trip) =>
  toBase64Url(JSON.stringify({ v: 1, s: trip.startDate, d: trip.days.map(d => [d.stayId || '', d.placeIds]) }));

export const decodeTrip = (code: string): Trip | null => {
  try {
    if (code.length > 4000) return null;
    const data = JSON.parse(fromBase64Url(code));
    if (!data || data.v !== 1 || !Array.isArray(data.d)) return null;
    return sanitizeTrip({
      startDate: data.s,
      days: data.d.map((entry: unknown) =>
        Array.isArray(entry) ? { stayId: entry[0] || null, placeIds: entry[1] } : null
      ),
    });
  } catch {
    return null;
  }
};

export const useTrip = () => {
  const [trip, setTripState] = useState<Trip>(() => readTrip());

  useEffect(() => {
    const onSync = (e: Event) => setTripState((e as CustomEvent<Trip>).detail);
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) setTripState(readTrip());
    };
    window.addEventListener(SYNC_EVENT, onSync);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(SYNC_EVENT, onSync);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const tripRef = useRef(trip);
  tripRef.current = trip;

  // save outside React's updater, so other open copies of the hook sync safely
  const setTrip = useCallback((next: Trip | ((prev: Trip) => Trip)) => {
    const value = typeof next === 'function' ? next(tripRef.current) : next;
    tripRef.current = value;
    setTripState(value);
    writeTrip(value);
  }, []);

  return { trip, setTrip, isEmpty: isTripEmpty(trip) };
};
