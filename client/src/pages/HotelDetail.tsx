import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { supabase } from '../utils/supabase';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { Button } from '../components/Button';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from 'react-i18next';
import { ClaimPropertyModal } from '../components/ClaimPropertyModal';
import { CHIANG_DAO_ATLAS_STAYS } from '../utils/chiangDaoStays';
import { useSavedStays } from '../hooks/useSavedStays';
import { getStayPracticalInfo } from '../utils/stayPracticalInfo';
import { parseLineContact } from '../utils/line';
import { NearbyPlaces } from '../components/NearbyPlaces';
import './HotelDetail.css';

/** LINE-style chat bubble, drawn in currentColor */
const LineIcon: React.FC<{ size?: number }> = ({ size = 18 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true">
    <path d="M12 3C6.5 3 2 6.6 2 11c0 3.9 3.5 7.2 8.3 7.9.3.1.8.2.9.5.1.3.1.7 0 1l-.1.9c0 .3-.2 1 .9.5 1.1-.5 5.9-3.5 8-5.9C21.4 14.3 22 12.7 22 11c0-4.4-4.5-8-10-8zm-3.6 10.4H6.5a.5.5 0 0 1-.5-.5V9.1a.5.5 0 0 1 1 0v3.3h1.4a.5.5 0 0 1 0 1zm2-.5a.5.5 0 0 1-1 0V9.1a.5.5 0 0 1 1 0v3.8zm4.6 0a.5.5 0 0 1-.9.3l-1.9-2.6v2.3a.5.5 0 0 1-1 0V9.1a.5.5 0 0 1 .9-.3l1.9 2.6V9.1a.5.5 0 0 1 1 0v3.8zm3.1-2.4a.5.5 0 0 1 0 1h-1.4v.9h1.4a.5.5 0 0 1 0 1h-1.9a.5.5 0 0 1-.5-.5V9.1c0-.3.2-.5.5-.5h1.9a.5.5 0 0 1 0 1h-1.4v.9h1.4z" />
  </svg>
);

interface TravelerReview {
  id: string;
  authorName: string;
  authorAvatar?: string;
  content: string;
  imageUrl?: string;
  rating?: number;
  createdAt?: string;
}

interface Hotel {
  id: string;
  name: string;
  type: string;
  rating: number;
  reviews: number;
  pricePerNight: number;
  priceType?: 'per_night' | 'per_person';
  currency: string;
  imageUrl: string;
  images: string[];
  isVerified: boolean;
  features: string[];
  amenities: string[];
  location: string;
  lat?: number | null;
  lng?: number | null;
  description: string;
  checkIn: string;
  checkOut: string;
  host: { name: string; since: string };
  contact: {
    phone: string;
    email: string;
    line?: string;
    facebookPage?: string;
    bankAccountName?: string;
  };
}

export const HotelDetail: React.FC = () => {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { isSaved, toggleSaved } = useSavedStays();
  const [selectedImage, setSelectedImage] = useState(0);
  const swipeRef = useRef<HTMLDivElement>(null);
  const [hotel, setHotel] = useState<Hotel | null>(null);
  const [loading, setLoading] = useState(true);
  const [showClaimModal, setShowClaimModal] = useState(false);
  const [travelerReviews, setTravelerReviews] = useState<TravelerReview[]>([]);

  // Fetch from API
  useEffect(() => {
    if (!id) return;
    const fetchHotel = async () => {
      const atlasMatch = CHIANG_DAO_ATLAS_STAYS.find(s => s.id === id);
      if (atlasMatch) {
        setHotel({
          id: atlasMatch.id,
          name: atlasMatch.name,
          type: atlasMatch.type,
          rating: Number(atlasMatch.rating || 0),
          reviews: Number(atlasMatch.reviews || 0),
          pricePerNight: Number(atlasMatch.pricePerNight || 800),
          priceType: atlasMatch.price_type || 'per_night',
          currency: atlasMatch.currency || 'THB',
          imageUrl: atlasMatch.imageUrl || '/doiluangbg.jpg',
          images: atlasMatch.images?.length ? atlasMatch.images : [atlasMatch.imageUrl || '/doiluangbg.jpg'],
          isVerified: Boolean(atlasMatch.isVerified),
          features: atlasMatch.features || [],
          amenities: atlasMatch.amenities || [],
          location: atlasMatch.location || 'Chiang Dao, Chiang Mai',
          description: atlasMatch.description || '',
          lat: atlasMatch.lat,
          lng: atlasMatch.lng,
          checkIn: '14:00',
          checkOut: '11:00',
          host: atlasMatch.host || { name: 'Local Chiang Dao Host', since: '2020' },
          contact: {
            phone: atlasMatch.contact?.phone || '',
            email: atlasMatch.contact?.email || '',
            line: atlasMatch.contact?.line || '',
            facebookPage: atlasMatch.contact?.facebookPage || '',
            bankAccountName: atlasMatch.contact?.bankAccountName || atlasMatch.host?.name || '',
          },
        });
        setLoading(false);
        return;
      }

      const { data, error } = await supabase
        .from('properties')
        .select(`
          *,
          profiles ( name, created_at )
        `)
        .eq('id', id)
        .single();
        
      if (error || !data) {
        setLoading(false);
        return;
      }
      
      const formatted: Hotel = {
        ...data,
        pricePerNight: Number(data.price_per_night || data.price || 0),
        priceType: data.price_type || 'per_night',
        rating: Number(data.rating || 0),
        reviews: Number(data.reviews || 0),
        imageUrl: data.image_url || data.images?.[0] || '',
        images: data.images?.length ? data.images : (data.image_url ? [data.image_url] : []),
        isVerified: Boolean(data.is_verified),
        checkIn: data.check_in || '14:00',
        checkOut: data.check_out || '11:00',
        features: data.features || [],
        amenities: data.amenities || [],
        location: data.location || (data.district ? `${data.district}, ${data.province || 'Chiang Mai'}` : 'Chiang Mai, Thailand'),
        host: {
          name: data.host_info?.name || data.profiles?.name || 'Local Host',
          since: data.host_info?.since || (data.profiles?.created_at ? new Date(data.profiles.created_at).getFullYear().toString() : '2024')
        },
        contact: data.contact || {
          phone: data.phone || '',
          email: data.email || '',
          line: data.line || ''
        }
      };
      
      setHotel(formatted);
      setLoading(false);
    };
    
    fetchHotel();
  }, [id]);

  // Fetch matching Traveler Journal reviews & photos for this stay
  useEffect(() => {
    if (!hotel) return;
    let cancelled = false;
    const primaryName = hotel.name.split('(')[0].trim();

    (async () => {
      try {
        const { data } = await supabase
          .from('posts')
          .select('id, author_name, author_avatar, content, image_url, rating, created_at, property_id, location_tag')
          .or(`property_id.eq.${hotel.id},location_tag.ilike.%${primaryName}%`)
          .order('created_at', { ascending: false })
          .limit(6);

        if (!cancelled && data) {
          const mappedReviews = data.map((p: any) => ({
            id: p.id,
            authorName: p.author_name || 'นักเดินทาง',
            authorAvatar: p.author_avatar,
            content: p.content || '',
            imageUrl: p.image_url,
            rating: p.rating ? Number(p.rating) : undefined,
            createdAt: p.created_at,
          }));
          setTravelerReviews(mappedReviews);

          // Compute real average rating & review count strictly from actual rated journal posts
          const rated = mappedReviews.filter((r) => typeof r.rating === 'number' && r.rating > 0);
          if (rated.length > 0) {
            const avg = Number(
              (rated.reduce((sum, r) => sum + (r.rating || 0), 0) / rated.length).toFixed(1)
            );
            setHotel((prev) =>
              prev && (prev.rating !== avg || prev.reviews !== rated.length)
                ? { ...prev, rating: avg, reviews: rated.length }
                : prev
            );
          } else {
            setHotel((prev) =>
              prev && (prev.rating !== 0 || prev.reviews !== 0)
                ? { ...prev, rating: 0, reviews: 0 }
                : prev
            );
          }
        }
      } catch {
        // Ignore offline/placeholder errors
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [hotel]);

  if (loading) {
    return (
      <div className="hotel-detail-page container section-padding animate-fade-in">
        <p style={{ textAlign: 'center', padding: '80px 0', color: '#8A94A6' }}>{t('hotelDetail.loading')}</p>
      </div>
    );
  }

  if (!hotel) {
    return (
      <div className="hotel-detail-page container section-padding animate-fade-in">
        <div className="not-found">
          <h1>{t('hotelDetail.notFoundTitle')}</h1>
          <p>{t('hotelDetail.notFoundBody')}</p>
          <Button variant="primary" size="md" onClick={() => navigate('/hotels')}>
            {t('hotelDetail.browseStays')}
          </Button>
        </div>
      </div>
    );
  }

  const lineContact = parseLineContact(hotel.contact?.line);
  const stayLat = Number(hotel.lat);
  const stayLng = Number(hotel.lng);
  const hasCoords = hotel.lat != null && hotel.lng != null && Number.isFinite(stayLat) && Number.isFinite(stayLng) && stayLat !== 0;
  // signed-in but unverified accounts must confirm their email before contacting hosts
  const contactLocked = !!(user && !user.isVerified);

  const amenityIcons: Record<string, string> = {
    'Wi-Fi': '✓', 'Wifi': '✓', 'Breakfast': '✓', 'Local Breakfast': '✓', 'Mountain View': '✓',
    'Balcony': '✓', 'Terrace': '✓', 'Hot Shower': '✓', 'Parking': '✓',
    'Garden': '✓', 'Fan': '✓', 'A/C': '✓', 'Air Conditioning': '✓',
    'Pool': '✓', 'Swimming Pool': '✓', 'Restaurant': '✓', 'Bar': '✓',
    'Room Service': '✓', 'Spa': '✓', 'Gym': '✓', 'Bicycles': '✓',
    'Kitchen': '✓', 'Library': '✓', 'Bird Watching': '✓',
  };

  const images = hotel.images?.length > 0 ? hotel.images : (hotel.imageUrl ? [hotel.imageUrl] : []);

  return (
    <div className="hotel-detail-page animate-fade-in">
      {/* Breadcrumb */}
      <div className="detail-breadcrumb container">
        <span className="breadcrumb-link" onClick={() => navigate('/')}>{t('hotelDetail.breadcrumbHome')}</span>
        <span className="breadcrumb-sep">›</span>
        <span className="breadcrumb-link" onClick={() => navigate('/hotels')}>{t('hotelDetail.breadcrumbHotels')}</span>
        <span className="breadcrumb-sep">›</span>
        <span className="breadcrumb-current">{hotel.name}</span>
      </div>

      {/* Mobile: full-bleed swipeable photos under the top bar */}
      {images.length > 0 && (
        <section className="detail-swipe" aria-label={hotel.name}>
          <div
            className="detail-swipe-track"
            ref={swipeRef}
            onScroll={e => {
              const el = e.currentTarget;
              const i = Math.round(el.scrollLeft / el.clientWidth);
              if (i !== selectedImage) setSelectedImage(i);
            }}
          >
            {images.map((img, i) => (
              <img
                key={i}
                src={img}
                alt={`${hotel.name} — ${i + 1}`}
                className="detail-swipe-img"
                loading={i === 0 ? 'eager' : 'lazy'}
              />
            ))}
          </div>
          {images.length > 1 && (
            <>
              {images.length <= 8 && (
                <div className="detail-swipe-dots" aria-hidden="true">
                  {images.map((_, i) => (
                    <span key={i} className={i === selectedImage ? 'is-active' : ''} />
                  ))}
                </div>
              )}
              <span className="detail-swipe-count">{selectedImage + 1} / {images.length}</span>
            </>
          )}
        </section>
      )}

      {/* Photo Gallery */}
      {images.length > 0 && (
        <section className="detail-gallery container">
          <div className="gallery-main">
            <img
              src={images[selectedImage]}
              alt={`${hotel.name} — ${selectedImage + 1}`}
              className="gallery-main-img"
            />
            <div className="gallery-photo-count">
              {t('hotelDetail.photoCount', { current: selectedImage + 1, total: images.length })}
            </div>
          </div>
          <div className="gallery-thumbs">
            {images.map((img, i) => (
              <div
                key={i}
                className={`gallery-thumb ${i === selectedImage ? 'active' : ''}`}
                onClick={() => setSelectedImage(i)}
              >
                <img src={img} alt={`Thumbnail ${i + 1}`} />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Content */}
      <div className="detail-content container">
        {/* Left column — info */}
        <div className="detail-info">
          {/* Header */}
          <div className="detail-header">
            <div className="detail-title-row">
              <div>
                <span className="detail-type-badge">{hotel.type}</span>
                <h1 className="detail-title">{hotel.name}</h1>
                <p className="detail-location">
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z" />
                    <circle cx="12" cy="9.5" r="2.5" />
                  </svg>
                  {hotel.location}
                </p>
              </div>
              {hotel.reviews > 0 && hotel.rating > 0 ? (
                <div className="detail-rating-block">
                  <span className="detail-rating-score">{hotel.rating}</span>
                  <div className="detail-rating-meta">
                    <span className="detail-rating-label">
                      {hotel.rating >= 4.8
                        ? t('hotelDetail.ratingExceptional')
                        : hotel.rating >= 4.5
                          ? t('hotelDetail.ratingExcellent')
                          : t('hotelDetail.ratingVeryGood')}
                    </span>
                    <span className="detail-reviews">{t('hotelDetail.reviewsCount', { count: hotel.reviews })}</span>
                  </div>
                </div>
              ) : (
                <div className="detail-rating-block new-property">
                  <span className="detail-new-chip">{t('hotelDetail.newBadge')}</span>
                  <span className="detail-new-note">{t('hotelDetail.noReviewsYet')}</span>
                </div>
              )}
            </div>
            {hotel.isVerified && (
              <div className="detail-verified-banner">
                <VerifiedBadge />
                <span>{t('hotelDetail.verifiedBanner')}</span>
              </div>
            )}

            <div className="detail-quick-actions">
              <button
                type="button"
                className={`detail-save-btn${isSaved(hotel.id) ? ' is-saved' : ''}`}
                onClick={() => toggleSaved(hotel.id)}
                aria-pressed={isSaved(hotel.id)}
              >
                <svg viewBox="0 0 24 24" width="16" height="16" fill={isSaved(hotel.id) ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2">
                  <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
                </svg>
                <span>{isSaved(hotel.id) ? t('hotelDetail.savedStay') : t('hotelDetail.saveStay')}</span>
              </button>
            </div>
          </div>

          {/* Chiang Dao Know Before You Go — Practical Info */}
          <div className="detail-section">
            <h2>{t('hotelDetail.practicalTitle')}</h2>
            <div className="practical-grid">
              {getStayPracticalInfo(hotel).map((item) => (
                <div key={item.key} className={`practical-card tone-${item.tone}`}>
                  <span className="practical-label">{t(item.labelKey)}</span>
                  <strong className="practical-value">{t(item.valueKey)}</strong>
                </div>
              ))}
            </div>
          </div>

          {/* Description */}
          {hotel.description && (
            <div className="detail-section">
              <h2>{t('hotelDetail.aboutTitle')}</h2>
              <p className="detail-description">{hotel.description}</p>
            </div>
          )}

          {/* Amenities */}
          {hotel.amenities?.length > 0 && (
            <div className="detail-section">
              <h2>{t('hotelDetail.amenitiesTitle')}</h2>
              <div className="amenities-grid">
                {hotel.amenities.map((amenity) => (
                  <div key={amenity} className="amenity-item">
                    <span className="amenity-icon">{amenityIcons[amenity] || '✓'}</span>
                    <span>{amenity}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Check-in / Check-out */}
          {hotel.checkIn && (
            <div className="detail-section">
              <h2>{t('hotelDetail.houseRulesTitle')}</h2>
              <div className="rules-grid">
                <div className="rule-item">
                  <span className="rule-icon"></span>
                  <div>
                    <strong>{t('hotelDetail.checkIn')}</strong>
                    <span>{t('hotelDetail.checkInAfter', { time: hotel.checkIn })}</span>
                  </div>
                </div>
                <div className="rule-item">
                  <span className="rule-icon"></span>
                  <div>
                    <strong>{t('hotelDetail.checkOut')}</strong>
                    <span>{t('hotelDetail.checkOutBefore', { time: hotel.checkOut })}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Location Map */}
          <div className="detail-section">
            <h2>{t('hotelDetail.locationTitle')}</h2>
            {hasCoords ? (
              <>
                <p className="location-line">
                  <span>{hotel.location}</span>
                  <a href={`https://www.google.com/maps/search/?api=1&query=${stayLat},${stayLng}`} target="_blank" rel="noopener noreferrer">
                    {t('nearby.openInMaps')}
                  </a>
                </p>
                <NearbyPlaces lat={stayLat} lng={stayLng} stayName={hotel.name} />
              </>
            ) : (
            <>
            <div className="map-container" style={{ width: '100%', height: '400px', borderRadius: '20px', overflow: 'hidden', marginTop: '16px', boxShadow: '0 4px 15px rgba(0,0,0,0.05)' }}>
              <iframe
                title={`Map of ${hotel.name}`}
                width="100%"
                height="100%"
                style={{ border: 0 }}
                loading="lazy"
                allowFullScreen
                referrerPolicy="no-referrer-when-downgrade"
                src={`https://maps.google.com/maps?width=100%25&height=600&hl=th&q=${encodeURIComponent(hotel.name + ', ' + (hotel.location || 'Chiang Dao, Thailand'))}&t=&z=14&ie=UTF8&iwloc=B&output=embed`}
              ></iframe>
            </div>
            <p style={{ marginTop: '16px', fontSize: '0.95rem', color: '#64748b', display: 'flex', alignItems: 'center', gap: '8px' }}>
              {hotel.location}
            </p>
            </>
            )}
          </div>

          {/* Contact */}
          {hotel.contact && (
            <div className="detail-section">
              <h2>{t('hotelDetail.contactTitle')}</h2>
              <div className="contact-grid">
                {hotel.contact.phone && (
                  <div className="contact-item">
                    <span className="contact-icon"></span>
                    <div>
                      <strong>{t('hotelDetail.phone')}</strong>
                      <a href={`tel:${hotel.contact.phone}`}>{hotel.contact.phone}</a>
                    </div>
                  </div>
                )}
                {hotel.contact.email && (
                  <div className="contact-item">
                    <span className="contact-icon"></span>
                    <div>
                      <strong>{t('hotelDetail.email')}</strong>
                      <a href={`mailto:${hotel.contact.email}`}>{hotel.contact.email}</a>
                    </div>
                  </div>
                )}
                {hotel.contact.line && (
                  <div className="contact-item">
                    <span className="contact-icon contact-icon-line"><LineIcon size={16} /></span>
                    <div>
                      <strong>{t('hotelDetail.lineId')}</strong>
                      {lineContact ? (
                        <a href={lineContact.url} target="_blank" rel="noopener noreferrer">{lineContact.label}</a>
                      ) : (
                        <span>{hotel.contact.line}</span>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Anti-Scam / Fake-Page Verification Card */}
              {(hotel.contact.bankAccountName || hotel.contact.facebookPage || hotel.contact.phone) && (
                <div className="anti-scam-card">
                  <div className="anti-scam-head">
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                      <polyline points="9 12 11 14 15 10" />
                    </svg>
                    <strong>{t('hotelDetail.antiScamTitle')}</strong>
                  </div>

                  <div className="anti-scam-rows">
                    {hotel.contact.bankAccountName && (
                      <div className="anti-scam-row">
                        <span>{hotel.isVerified ? t('hotelDetail.verifiedAccountName') : t('hotelDetail.listedAccountName')}</span>
                        <strong>{hotel.contact.bankAccountName}</strong>
                      </div>
                    )}
                    {hotel.contact.phone && (
                      <div className="anti-scam-row">
                        <span>{hotel.isVerified ? t('hotelDetail.verifiedPhone') : t('hotelDetail.listedPhone')}</span>
                        <strong>{hotel.contact.phone}</strong>
                      </div>
                    )}
                    {hotel.contact.facebookPage && /^https?:\/\//i.test(hotel.contact.facebookPage) && (
                      <div className="anti-scam-row">
                        <span>{t('hotelDetail.officialFacebook')}</span>
                        <a
                          href={hotel.contact.facebookPage}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="anti-scam-fb-link"
                        >
                          {t('hotelDetail.openFacebook')} ↗
                        </a>
                      </div>
                    )}
                  </div>

                  <p className="anti-scam-tip">{t('hotelDetail.antiScamTip')}</p>
                </div>
              )}
            </div>
          )}

          {/* Traveler Reviews & Photos from Community Journal */}
          <div className="detail-section">
            <div className="detail-reviews-head">
              <h2>{t('hotelDetail.travelerReviewsTitle')}</h2>
              <button
                type="button"
                className="detail-write-review-btn"
                onClick={() => navigate('/community')}
              >
                {t('hotelDetail.writeReview')}
              </button>
            </div>

            {travelerReviews.length > 0 ? (
              <div className="detail-traveler-reviews">
                {travelerReviews.map((rev) => (
                  <article key={rev.id} className="dtr-card">
                    <div className="dtr-author">
                      <span className="dtr-avatar">
                        {rev.authorAvatar ? (
                          <img src={rev.authorAvatar} alt={rev.authorName} />
                        ) : (
                          rev.authorName.charAt(0).toUpperCase()
                        )}
                      </span>
                      <div className="dtr-author-meta">
                        <strong>{rev.authorName}</strong>
                        {rev.rating && <span className="dtr-stars">★ {rev.rating.toFixed(1)}</span>}
                      </div>
                    </div>
                    {rev.content && <p className="dtr-text">{rev.content}</p>}
                    {rev.imageUrl && (
                      <img src={rev.imageUrl} alt={rev.authorName} className="dtr-photo" loading="lazy" />
                    )}
                  </article>
                ))}
              </div>
            ) : (
              <div className="detail-reviews-empty">
                <p>{t('hotelDetail.travelerReviewsEmpty')}</p>
              </div>
            )}
          </div>
        </div>

        {/* Right column — booking sidebar */}
        <aside className="detail-sidebar" id="stay-contact">
          <div className="sidebar-card">
            <div className="sidebar-price">
              <span className="price-label">{t('hotelDetail.from')}</span>
              <span className="price-amount">฿{hotel.pricePerNight.toLocaleString()}</span>
              <span className="price-unit">{hotel.priceType === 'per_person' ? t('common.perPerson') : t('common.perNight')}</span>
            </div>

            {hotel.host && (
              <div className="sidebar-host">
                <div className="host-avatar">
                  {hotel.host.name.charAt(0)}
                </div>
                <div className="host-info">
                  <strong>{hotel.host.name}</strong>
                  <span>{t('hotelDetail.hostSince', { year: hotel.host.since })}</span>
                </div>
              </div>
            )}

            {hotel.features?.length > 0 && (
              <div className="sidebar-features">
                {hotel.features.map((f) => (
                  <span key={f} className="feature-tag">✓ {f}</span>
                ))}
              </div>
            )}

            {user && !user.isVerified && (
              <div className="verification-lock-notice" style={{
                background: '#fff1f0',
                border: '1px solid #ffa39e',
                padding: '12px',
                borderRadius: '8px',
                marginBottom: '16px',
                fontSize: '0.85rem'
              }}>
                {t('hotelDetail.verifyToContact')}
              </div>
            )}

            {/* LINE is how most Thai homestays take bookings, so it leads when the host gave one */}
            {lineContact && (
              <a
                className={`sidebar-line-btn${contactLocked ? ' is-disabled' : ''}`}
                href={contactLocked ? undefined : lineContact.url}
                target="_blank"
                rel="noopener noreferrer"
                aria-disabled={contactLocked || undefined}
              >
                <LineIcon />
                <span>{t('hotelDetail.chatLine')}</span>
              </a>
            )}
            {lineContact && <p className="sidebar-line-hint">{t('hotelDetail.lineHint')}</p>}
            <Button
              variant={lineContact ? 'outline' : 'primary'}
              size={lineContact ? 'md' : 'lg'}
              className={lineContact ? 'sidebar-msg-btn' : 'sidebar-book-btn'}
              disabled={contactLocked}
              onClick={() => hotel.contact?.phone ? window.open(`tel:${hotel.contact.phone}`) : null}
            >
              {t('hotelDetail.callHost')} {hotel.contact?.phone ? `(${hotel.contact.phone})` : ''}
            </Button>
            {hotel.contact?.facebookPage && /^https?:\/\//i.test(hotel.contact.facebookPage) && (
              <Button
                variant="outline"
                size="md"
                className="sidebar-msg-btn"
                style={{ borderColor: '#1877F2', color: '#1877F2', fontWeight: 600, marginTop: '8px' }}
                onClick={() => window.open(hotel.contact.facebookPage, '_blank', 'noopener,noreferrer')}
              >
                {t('hotelDetail.openFacebook')}
              </Button>
            )}
            <Button
              variant="outline"
              size="md"
              className="sidebar-msg-btn"
              disabled={!!(user && !user.isVerified)}
              onClick={() => hotel.contact?.email ? window.open(`mailto:${hotel.contact.email}?subject=Booking Inquiry for ${hotel.name}`) : null}
            >
              {t('hotelDetail.sendEmail')}
            </Button>

            {/* Claim Property Banner for Owners (shown until an owner's claim is approved) */}
            {!hotel.isVerified && (
              <div style={{
                marginTop: '20px',
                padding: '14px',
                background: '#f8fafc',
                border: '1px dashed #cbd5e1',
                borderRadius: '12px',
                textAlign: 'center'
              }}>
                <span style={{ fontSize: '0.82rem', color: '#64748b', display: 'block', marginBottom: '8px' }}>
                  {t('hotelDetail.ownerQuestion')}
                </span>
                <button
                  type="button"
                  onClick={() => setShowClaimModal(true)}
                  style={{
                    width: '100%',
                    background: '#ffffff',
                    border: '1.5px solid #2e7d32',
                    color: '#2e7d32',
                    borderRadius: '8px',
                    padding: '8px 12px',
                    fontSize: '0.85rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px',
                    transition: 'all 0.2s'
                  }}
                  onMouseEnter={e => {
                    e.currentTarget.style.background = '#2e7d32';
                    e.currentTarget.style.color = '#ffffff';
                  }}
                  onMouseLeave={e => {
                    e.currentTarget.style.background = '#ffffff';
                    e.currentTarget.style.color = '#2e7d32';
                  }}
                >
                  {t('hotelDetail.claimListing')}
                </button>
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Mobile: sticky price + contact bar above the bottom nav */}
      <div className="detail-mobile-cta">
        <div className="dmc-price">
          <span className="dmc-from">{t('hotelDetail.from')}</span>
          <strong>฿{hotel.pricePerNight.toLocaleString()}</strong>
          <span className="dmc-unit">{hotel.priceType === 'per_person' ? t('common.perPerson') : t('common.perNight')}</span>
        </div>
        {lineContact && !contactLocked ? (
          <a className="dmc-btn dmc-btn-line" href={lineContact.url} target="_blank" rel="noopener noreferrer">
            <LineIcon size={16} />
            {t('hotelDetail.chatLine')}
          </a>
        ) : (
          <button
            type="button"
            className="dmc-btn"
            onClick={() => document.getElementById('stay-contact')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
          >
            {t('hotelDetail.contactStay')}
          </button>
        )}
      </div>

      {/* Claim Property Modal */}
      <ClaimPropertyModal
        isOpen={showClaimModal}
        onClose={() => setShowClaimModal(false)}
        preselectedPropertyId={hotel.id}
        preselectedPropertyName={hotel.name}
      />
    </div>
  );
};
