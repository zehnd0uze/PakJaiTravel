import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../utils/supabase';
import { CHIANG_DAO_ATLAS_STAYS } from '../utils/chiangDaoStays';

export interface StaySummary {
  id: string;
  name: string;
  type: string;
  location: string;
  district?: string;
  pricePerNight: number;
  priceType?: 'per_night' | 'per_person';
  rating: number;
  reviews: number;
  imageUrl: string;
  features?: string[];
  amenities?: string[];
  description?: string;
  lat?: number;
  lng?: number;
}

const ATLAS = new Map(CHIANG_DAO_ATLAS_STAYS.map(s => [s.id, s]));

/**
 * Stay details for a list of ids, in the same order: the curated Chiang Dao
 * stays come from the bundle, anything else is fetched from the listings.
 */
export const useStayDetails = (ids: string[]) => {
  const [live, setLive] = useState<Record<string, StaySummary>>({});
  const [loading, setLoading] = useState(false);
  const key = ids.join(',');

  useEffect(() => {
    const missing = ids.filter(id => !ATLAS.has(id) && !live[id]);
    if (missing.length === 0) return;

    let cancelled = false;
    setLoading(true);
    (async () => {
      try {
        const { data } = await supabase.from('properties').select('*').in('id', missing);
        if (cancelled || !data) return;
        const next: Record<string, StaySummary> = {};
        data.forEach((p: any) => {
          next[p.id] = {
            id: p.id,
            name: p.name,
            type: p.type || 'Homestay',
            location: p.location || `${p.district || 'Chiang Dao'}, ${p.province || 'Chiang Mai'}`,
            district: p.district,
            pricePerNight: Number(p.price_per_night || p.price || 0),
            priceType: p.price_type || 'per_night',
            rating: Number(p.rating || 0),
            reviews: Number(p.reviews || 0),
            imageUrl: p.image_url || (Array.isArray(p.images) && p.images[0]) || '/doiluangbg.jpg',
            features: p.features || [],
            amenities: p.amenities || [],
            description: p.description || '',
            lat: Number(p.lat) || undefined,
            lng: Number(p.lng) || undefined,
          };
        });
        setLive(prev => ({ ...prev, ...next }));
      } catch {
        // offline or listings unavailable: curated stays still show
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const stays = useMemo<StaySummary[]>(() => {
    const out: StaySummary[] = [];
    ids.forEach(id => {
      const atlas = ATLAS.get(id);
      if (atlas) {
        out.push({
          id: atlas.id,
          name: atlas.name,
          type: atlas.type,
          location: atlas.location || atlas.zoneLabel,
          district: atlas.district,
          pricePerNight: Number(atlas.pricePerNight || 0),
          priceType: atlas.price_type || 'per_night',
          rating: Number(atlas.rating || 0),
          reviews: Number(atlas.reviews || 0),
          imageUrl: atlas.imageUrl || '/doiluangbg.jpg',
          features: atlas.features || [],
          amenities: atlas.amenities || [],
          description: atlas.description || '',
          lat: atlas.lat,
          lng: atlas.lng,
        });
      } else if (live[id]) {
        out.push(live[id]);
      }
    });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, live]);

  return { stays, loading };
};
