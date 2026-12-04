import React, { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { useFollows } from '../hooks/useFollows';
import { useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../utils/supabase';
import { uploadToCloudinary } from '../utils/cloudinary';
import { IMAGE_ACCEPT, imageErrorMessage } from '../utils/imageSafety';
import PostCard from '../components/PostCard';
import CreatePostModal from '../components/CreatePostModal';
import ProfileSettingsModal from '../components/ProfileSettingsModal';
import JournalModal from '../components/JournalModal';
import FindFriendsModal from '../components/FindFriendsModal';
import { type Post, type PublicTraveler } from '../types';
import './ProfilePage.css';




const ProfilePage: React.FC = () => {
  const { t } = useTranslation();
  const { userId: routeUserId } = useParams<{ userId?: string }>();
  const { user, loading: authLoading, logout, updateProfile, openAuthModal } = useAuth();
  const { followingCount: myFollowingCount, isFollowing, toggleFollow, busyId } = useFollows();
  const navigate = useNavigate();

  const isOwnProfile = !routeUserId || (Boolean(user) && routeUserId === user?.id);
  const targetUserId = isOwnProfile ? user?.id : routeUserId;

  const [publicProfile, setPublicProfile] = useState<PublicTraveler | null>(null);
  const [followersCount, setFollowersCount] = useState(0);
  const [followingCount, setFollowingCount] = useState(0);
  const [friendsModalMode, setFriendsModalMode] = useState<'discover' | 'followers' | 'following' | null>(null);

  const [userPosts, setUserPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'grid' | 'feed'>('grid');
  const [isBottomSheetOpen, setIsBottomSheetOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [coverMenuOpen, setCoverMenuOpen] = useState(false);
  const [viewingPhoto, setViewingPhoto] = useState<'avatar' | 'cover' | null>(null);
  const [activeJournal, setActiveJournal] = useState<number | null>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const coverMenuRef = useRef<HTMLDivElement>(null);

  // Close the cover upload menu when clicking anywhere outside it
  useEffect(() => {
    if (!coverMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (coverMenuRef.current?.contains(e.target as Node)) return;
      setCoverMenuOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [coverMenuOpen]);

  // Only redirect guests on /profile (not when browsing a friend's public /profile/:userId)
  useEffect(() => {
    if (!routeUserId && !authLoading && !user) {
      navigate('/');
      openAuthModal('login');
    }
  }, [routeUserId, authLoading, user, navigate, openAuthModal]);

  const fetchUserPosts = async () => {
    if (!targetUserId) return;
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('posts')
        .select('*, comments(*)')
        .eq('user_id', targetUserId)
        .order('created_at', { ascending: false });

      if (error) throw error;

      const formatted: Post[] = (data || []).map(p => ({
        ...p,
        userId: p.user_id,
        authorName: p.author_name,
        authorAvatar: p.author_avatar,
        imageUrl: p.image_url,
        locationTag: p.location_tag,
        priceRating: p.price_rating,
        propertyId: p.property_id,
        createdAt: p.created_at,
        updatedAt: p.updated_at,
        comments: (p.comments || [])
          .map((c: { id: string; user_id: string; author_name: string; author_avatar: string; text: string; parent_id?: string | null; likes?: string[]; created_at: string }) => ({
            id: c.id,
            userId: c.user_id,
            authorName: c.author_name,
            authorAvatar: c.author_avatar,
            text: c.text,
            parentId: c.parent_id || null,
            likes: c.likes || [],
            createdAt: c.created_at,
          }))
          .sort((a: { createdAt: string }, b: { createdAt: string }) => (a.createdAt || '').localeCompare(b.createdAt || '')),
      }));
      setUserPosts(formatted);

      // Load public profile & real follower/following counts
      const { data: pubData, error: pubErr } = await supabase.rpc('get_public_profile', {
        target_user_id: targetUserId,
      });

      if (!pubErr && Array.isArray(pubData) && pubData[0]) {
        const row = pubData[0];
        setPublicProfile({
          id: row.id,
          name: row.name,
          avatar: row.avatar,
          coverPhoto: row.cover_photo,
          role: row.role,
          isVerified: Boolean(row.is_verified),
          followersCount: Number(row.followers_count || 0),
          followingCount: Number(row.following_count || 0),
        });
        setFollowersCount(Number(row.followers_count || 0));
        setFollowingCount(Number(row.following_count || 0));
      } else if (!isOwnProfile && formatted[0]) {
        // Fallback from posts if get_public_profile RPC hasn't been run yet
        setPublicProfile({
          id: targetUserId,
          name: formatted[0].authorName || 'Traveler',
          avatar: formatted[0].authorAvatar,
          role: 'user',
        });
      }
    } catch (err) {
      console.error('Failed to fetch user posts', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (targetUserId) fetchUserPosts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetUserId]);

  const handlePostUpdate = (updatedPost: Post) => {
    setUserPosts((prev) => prev.map((p) => (p.id === updatedPost.id ? updatedPost : p)));
  };

  /** Generic photo-upload helper */
  const handlePhotoUpload = async (
    file: File,
    field: 'avatar' | 'coverPhoto',
    setUploading: (v: boolean) => void
  ) => {
    if (!user || !isOwnProfile) return;
    setUploading(true);
    setUploadError(null);
    try {
      const url = await uploadToCloudinary(file);
      await updateProfile({ [field]: url });
    } catch (err) {
      console.error(`Failed to upload ${field}:`, err);
      setUploadError(imageErrorMessage(err, t, t('profile.uploadError')));
    } finally {
      setUploading(false);
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  const handleToggleFollowProfile = async () => {
    if (!targetUserId || isOwnProfile) return;
    const nowFollowing = await toggleFollow(targetUserId);
    if (user) {
      setFollowersCount(prev => Math.max(0, prev + (nowFollowing ? 1 : -1)));
    }
  };

  if (isOwnProfile && !user) return null;

  const displayName = isOwnProfile ? user!.name : (publicProfile?.name || userPosts[0]?.authorName || 'Traveler');
  const displayRole = isOwnProfile ? user!.role : (publicProfile?.role || 'user');
  // the verified tick is for hosts; regular travelers don't get one
  const displayVerified =
    displayRole === 'host' && (isOwnProfile ? user!.isVerified : Boolean(publicProfile?.isVerified));
  const displayAvatar = isOwnProfile ? user!.avatar : publicProfile?.avatar;
  const displayCover = isOwnProfile ? user!.coverPhoto : publicProfile?.coverPhoto;
  const effectiveFollowingCount = isOwnProfile ? Math.max(followingCount, myFollowingCount) : followingCount;
  const followingThisUser = Boolean(!isOwnProfile && targetUserId && isFollowing(targetUserId));

  const totalReviews = userPosts.length;

  const avatarSrc =
    displayAvatar ||
    `https://ui-avatars.com/api/?name=${encodeURIComponent(displayName)}&background=2C4C3B&color=fff&size=200`;

  const coverSrc =
    displayCover ||
    'https://images.unsplash.com/photo-1540932239986-30128078f3ea?ixlib=rb-4.0.3&auto=format&fit=crop&w=2000&q=80';

  return (
    <div className="profile-page ig-profile-page">
      {/* ── Instagram-Style Mobile Top Bar ── */}
      <div className="ig-top-bar">
        <div className="ig-username">
          {displayName}
          {displayVerified && (
            <svg viewBox="0 0 24 24" width="14" height="14" fill="#3897f0" style={{ marginLeft: '4px' }}>
              <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10 10-4.5 10-10S17.5 2 12 2zm-1.9 14.7L6 12.6l1.5-1.5 2.6 2.6 6.4-6.4 1.5 1.5-7.9 7.9z"/>
            </svg>
          )}
        </div>
        {isOwnProfile && (
          <div className="ig-top-actions">
            <button onClick={() => setIsModalOpen(true)} aria-label={t('profile.newJournal')}>
              <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="18" height="18" rx="4" ry="4" fill="none"></rect>
                <line x1="12" y1="8" x2="12" y2="16"></line>
                <line x1="8" y1="12" x2="16" y2="12"></line>
              </svg>
            </button>
            <button onClick={() => setIsBottomSheetOpen(true)} aria-label="Menu">
              <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="3" y1="12" x2="21" y2="12"></line>
                <line x1="3" y1="6" x2="21" y2="6"></line>
                <line x1="3" y1="18" x2="21" y2="18"></line>
              </svg>
            </button>
          </div>
        )}
      </div>

      {/* ── Cover Photo (full-bleed cinematic panorama) ── */}
      <div className="profile-cover">
        <img
          src={coverSrc}
          alt="Cover"
          className={`cover-img${uploadingCover ? ' uploading' : ''}`}
        />
        <div className="cover-overlay" />
      </div>

      <div className="ig-profile-container">
        {/* ── Profile hero: centered in the cover image ── */}
        <div
          className="ig-profile-hero"
          style={{ ['--profile-cover' as string]: `url("${coverSrc}")` }}
        >
          <div className="ig-avatar-container">
            <div
              className="ig-story-ring"
              onClick={() => setViewingPhoto('avatar')}
              role="button"
              tabIndex={0}
              aria-label="View profile picture"
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setViewingPhoto('avatar'); }}
            >
              <img
                src={avatarSrc}
                alt={displayName}
                className={`ig-avatar${uploadingAvatar ? ' uploading' : ''}`}
              />
            </div>
            {isOwnProfile && (
              <input
                ref={avatarInputRef}
                type="file"
                accept={IMAGE_ACCEPT}
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handlePhotoUpload(file, 'avatar', setUploadingAvatar);
                  e.target.value = '';
                }}
              />
            )}
          </div>

          <div className="ig-identity-stack">
            <div className="ig-bio-section">
              <h1 className="ig-display-name">{displayName}</h1>
              <div className="ig-category">
                {displayRole === 'host' ? t('profile.roleHost') : t('profile.roleTraveler')}
              </div>
            </div>

            <div className="ig-stats-container">
              <div className="ig-stat-item">
                <span className="ig-stat-num">{totalReviews}</span>
                <span className="ig-stat-label">{t('profile.statsJournals')}</span>
              </div>
              <button
                type="button"
                className="ig-stat-item ig-stat-btn"
                onClick={() => setFriendsModalMode('followers')}
              >
                <span className="ig-stat-num">{followersCount}</span>
                <span className="ig-stat-label">{t('profile.statsFollowers')}</span>
              </button>
              <button
                type="button"
                className="ig-stat-item ig-stat-btn"
                onClick={() => setFriendsModalMode('following')}
              >
                <span className="ig-stat-num">{effectiveFollowingCount}</span>
                <span className="ig-stat-label">{t('profile.statsFollowing')}</span>
              </button>
            </div>

            {uploadError && <p className="upload-error" style={{ margin: '4px 0' }}>{uploadError}</p>}

            {/* ── Action Buttons right under the profile details in the center ── */}
            <div className={`ig-action-buttons${isOwnProfile ? ' ig-action-buttons--own' : ''}`}>
              {isOwnProfile ? (
                <>
                  <button className="ig-action-btn ig-edit-btn" onClick={() => setIsSettingsOpen(true)}>
                    <svg className="ig-tile-icon" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M12 20h9" />
                      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                    </svg>
                    <span>{t('profile.editProfile')}</span>
                  </button>
                  <button className="ig-action-btn ig-tile" onClick={() => setFriendsModalMode('discover')}>
                    <span className="ig-tile-title">
                      <svg className="ig-tile-icon" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                        <circle cx="9" cy="7" r="4" />
                        <path d="M19 8v6M22 11h-6" />
                      </svg>
                      {t('social.findFriends')}
                    </span>
                  </button>
                  <button className="ig-action-btn ig-tile" onClick={() => navigate('/saved')}>
                    <span className="ig-tile-title">
                      <svg className="ig-tile-icon" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7Z" />
                      </svg>
                      {t('profile.savedPlaces')}
                    </span>
                  </button>
                  {displayRole === 'host' ? (
                    <button className="ig-action-btn ig-tile" onClick={() => navigate('/dashboard')}>
                      <span className="ig-tile-title">
                        <svg className="ig-tile-icon" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <rect x="3" y="3" width="7" height="9" rx="1.5" />
                          <rect x="14" y="3" width="7" height="5" rx="1.5" />
                          <rect x="14" y="12" width="7" height="9" rx="1.5" />
                          <rect x="3" y="16" width="7" height="5" rx="1.5" />
                        </svg>
                        {t('profile.hostDashboard')}
                      </span>
                    </button>
                  ) : (
                    <button className="ig-action-btn ig-tile" onClick={() => navigate('/become-host')}>
                      <span className="ig-tile-title">
                        <svg className="ig-tile-icon" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1Z" />
                        </svg>
                        {t('profile.becomeHost')}
                      </span>
                    </button>
                  )}

                  <div className="cover-upload-wrap" ref={coverMenuRef}>
                    <button
                      type="button"
                      className="ig-action-btn ig-cover-btn"
                      onClick={() => setCoverMenuOpen(v => !v)}
                      disabled={uploadingCover}
                      title={t('profile.changeCover')}
                    >
                      <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                        <circle cx="12" cy="13" r="4" />
                      </svg>
                      <span>{uploadingCover ? t('profile.saving') : t('profile.cover')}</span>
                    </button>
                    {coverMenuOpen && (
                      <div className="ig-upload-menu">
                        <button
                          className="ig-upload-menu-item"
                          onClick={() => { setCoverMenuOpen(false); coverInputRef.current?.click(); }}
                        >
                          {t('profile.uploadCover')}
                        </button>
                        <button
                          className="ig-upload-menu-item"
                          onClick={() => { setCoverMenuOpen(false); setViewingPhoto('cover'); }}
                        >
                          {t('profile.viewCover')}
                        </button>
                      </div>
                    )}
                    <input
                      ref={coverInputRef}
                      type="file"
                      accept={IMAGE_ACCEPT}
                      className="sr-only"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handlePhotoUpload(file, 'coverPhoto', setUploadingCover);
                        e.target.value = '';
                      }}
                    />
                  </div>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className={`ig-action-btn${followingThisUser ? '' : ' ig-action-btn-primary'}`}
                    onClick={handleToggleFollowProfile}
                    disabled={busyId === targetUserId}
                  >
                    {followingThisUser ? t('social.following') : `+ ${t('social.follow')}`}
                  </button>
                  <button type="button" className="ig-action-btn" onClick={() => navigate('/community')}>
                    {t('social.backToCommunity')}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        {/* ── Journals card: borderless wide gallery below cover ── */}
        <div className="ig-content-card">
          <div className="ig-gallery-toolbar">
            <div className="ig-gallery-title-group">
              <h2 className="ig-gallery-heading">{t('profile.journalsTitle')}</h2>
              <span className="ig-gallery-count">{totalReviews}</span>
            </div>

            <div className="ig-gallery-controls">
              {isOwnProfile && (
                <button
                  type="button"
                  className="ig-share-moment-btn"
                  onClick={() => setIsModalOpen(true)}
                >
                  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="12" y1="5" x2="12" y2="19" />
                    <line x1="5" y1="12" x2="19" y2="12" />
                  </svg>
                  <span>{t('profile.newJournal')}</span>
                </button>
              )}

              <div className="ig-tabs-row" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === 'grid'}
                  className={`ig-tab ${viewMode === 'grid' ? 'active' : ''}`}
                  onClick={() => setViewMode('grid')}
                  title={t('profile.viewGrid')}
                >
                  <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor">
                    <path d="M3 3h7v7H3V3zm11 0h7v7h-7V3zm0 11h7v7h-7v-7zM3 14h7v7H3v-7z" />
                  </svg>
                  <span>{t('profile.viewGrid')}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === 'feed'}
                  className={`ig-tab ${viewMode === 'feed' ? 'active' : ''}`}
                  onClick={() => setViewMode('feed')}
                  title={t('profile.viewFeed')}
                >
                  <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor">
                    <path d="M3 4h18v2H3V4zm0 7h18v2H3v-2zm0 7h18v2H3v-2z" />
                  </svg>
                  <span>{t('profile.viewFeed')}</span>
                </button>
              </div>
            </div>
          </div>

          {/* ── Post Feed / Grid Content ── */}
          <div className="ig-content-area">
            {loading ? (
              <div className="profile-loading">{t('profile.loadingJournals')}</div>
            ) : userPosts.length > 0 ? (
              viewMode === 'grid' ? (
                <div className="ig-photo-grid">
                  {userPosts.map((post, i) => (
                    <div key={post.id} className="ig-grid-item" onClick={() => setActiveJournal(i)}>
                      {post.imageUrl ? (
                        <>
                          <img src={post.imageUrl} alt={post.content || 'Journal photo'} loading="lazy" />
                          <div className="ig-grid-hover-overlay">
                            {post.locationTag && (
                              <span className="ig-grid-loc">{post.locationTag}</span>
                            )}
                            {post.content && (
                              <p className="ig-grid-caption">{post.content}</p>
                            )}
                          </div>
                        </>
                      ) : (
                        <div className="ig-grid-item-text">
                          <p>{post.content?.substring(0, 80)}{post.content && post.content.length > 80 ? '...' : ''}</p>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="ig-feed-list">
                  {userPosts.map((post) => (
                    <PostCard key={post.id} post={post} onUpdate={handlePostUpdate} />
                  ))}
                </div>
              )
            ) : (
              <div className="ig-empty-state">
                <div className="ig-empty-icon">
                  <svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="3" width="18" height="18" rx="3" ry="3"></rect>
                    <circle cx="8.5" cy="8.5" r="1.5"></circle>
                    <polyline points="21 15 16 10 5 21"></polyline>
                  </svg>
                </div>
                <h2>{t('profile.emptyTitle')}</h2>
                <p>{t('profile.emptyBody')}</p>
                <button
                  type="button"
                  className="ig-share-moment-btn"
                  style={{ marginTop: '14px' }}
                  onClick={() => setIsModalOpen(true)}
                >
                  {t('profile.shareFirstPhoto')}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── Instagram-style Bottom Sheet Drawer ── */}
      {isBottomSheetOpen && (
        <>
          <div className="ig-bottom-sheet-backdrop" onClick={() => setIsBottomSheetOpen(false)} />
          <div className="ig-bottom-sheet">
            <div className="ig-bottom-sheet-handle" />
            <div className="ig-bottom-sheet-menu">
              <button className="ig-bs-item" onClick={() => { setIsBottomSheetOpen(false); setIsSettingsOpen(true); }}>
                <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 00.12-.61l-1.92-3.32a.488.488 0 00-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 00-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 00-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6A3.61 3.61 0 018.4 12c0-1.98 1.62-3.6 3.6-3.6s3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z"/></svg>
                {t('profile.settingsPrivacy')}
              </button>
              <button className="ig-bs-item" onClick={() => { setIsBottomSheetOpen(false); navigate('/saved'); }}>
                <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M17 3H7c-1.1 0-1.99.9-1.99 2L5 21l7-3 7 3V5c0-1.1-.9-2-2-2z"/></svg>
                {t('profile.saved')}
              </button>
              <button className="ig-bs-item" onClick={() => { setIsBottomSheetOpen(false); navigate('/community'); }}>
                <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5s-3 1.34-3 3 1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z"/></svg>
                {t('profile.communityJournal')}
              </button>
              <div className="ig-bs-divider" />
              <button className="ig-bs-item ig-bs-danger" onClick={handleLogout}>
                {t('profile.logout')}
              </button>
            </div>
          </div>
        </>
      )}

      {/* ── Photo viewer (Instagram-style, click anywhere to close) ── */}
      {viewingPhoto && (
        <div className="ig-photo-viewer" onClick={() => setViewingPhoto(null)}>
          <button className="ig-viewer-close" onClick={() => setViewingPhoto(null)} aria-label="Close">
            &times;
          </button>
          <div className="ig-viewer-body" onClick={(e) => e.stopPropagation()}>
            <img
              src={viewingPhoto === 'avatar' ? avatarSrc : coverSrc}
              alt={viewingPhoto === 'avatar' ? t('profile.changeAvatar') : t('profile.changeCover')}
              className={viewingPhoto === 'avatar' ? 'ig-viewer-avatar' : undefined}
            />
            {isOwnProfile && (
              <button
                className="ig-viewer-change"
                onClick={() => {
                  const ref = viewingPhoto === 'avatar' ? avatarInputRef : coverInputRef;
                  setViewingPhoto(null);
                  ref.current?.click();
                }}
              >
                {viewingPhoto === 'avatar' ? t('profile.changeAvatar') : t('profile.changeCover')}
              </button>
            )}
          </div>
        </div>
      )}

      {/* ── Find Friends / Followers / Following Modal ── */}
      <FindFriendsModal
        isOpen={friendsModalMode !== null}
        onClose={() => setFriendsModalMode(null)}
        mode={friendsModalMode || 'discover'}
        targetUserId={targetUserId}
      />

      {/* ── Journal post viewer (Instagram-style) ── */}
      {activeJournal !== null && userPosts[activeJournal] && (
        <JournalModal
          posts={userPosts}
          index={activeJournal}
          onClose={() => setActiveJournal(null)}
          onNavigate={setActiveJournal}
          onUpdate={handlePostUpdate}
        />
      )}

      {isSettingsOpen && (
        <ProfileSettingsModal onClose={() => setIsSettingsOpen(false)} />
      )}

      {isModalOpen && (
        <CreatePostModal
          onClose={() => setIsModalOpen(false)}
          onPostCreated={() => {
            setIsModalOpen(false);
            fetchUserPosts();
          }}
        />
      )}
    </div>
  );
};

export default ProfilePage;
