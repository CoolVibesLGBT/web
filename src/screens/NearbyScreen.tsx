import { Virtuoso } from 'react-virtuoso';
import { nearbyPage, nearbyRows, type NearbyCenter, type NearbyPerson } from '@/features/discovery/nearbyData';
import AnimatedEmptyState from '@/components/ui/AnimatedEmptyState';
import ViewTabs from '@/components/ui/ViewTabs';
import { useState, useEffect, useRef, useCallback, useMemo, startTransition } from 'react';
import { Grid, List, Square, RefreshCw, X, Map as MapIcon, Bubbles } from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';
import { useSettings } from '../contexts/SettingsContext';
import { UserCard } from '../features/profile/UserCard';
import { AnimatePresence, motion } from 'framer-motion';
import { api } from '../services/api';
import { useTranslation } from 'react-i18next';
import { useNavigate } from '@/router';
import { usePremiumAccess } from '@/hooks/usePremiumAccess';
import { PremiumGateModal } from '@/components/premium/PremiumGate';

import { useAtom } from 'jotai';

import { globalState } from '../state/nearby'; // atomun tanımlı olduğu dosya
import BubbleView from '../features/post/BubbleView';
import ProfileScreen from './ProfileScreen';
import FeatureAdCard from '@/components/ads/FeatureAdCard';
import { isFeatureEnabled } from '@/config/featureFlags';

type MapComponentType = typeof import('../features/map/Map').default;

type NearbyViewMode = 'bubble' | 'grid' | 'list' | 'card' | 'map';

const DEFAULT_NEARBY_LIMIT = 50;
const NEARBY_VIEW_MODE_STORAGE_KEY = 'nearbyViewMode';
const NEARBY_VIEW_MODES: NearbyViewMode[] = ['bubble', 'grid', 'list', 'card', 'map'];

const isNearbyViewMode = (value: unknown): value is NearbyViewMode => (
  typeof value === 'string' && (NEARBY_VIEW_MODES as string[]).includes(value)
);

const NearbyScreen: React.FC = () => {
  const { theme } = useTheme();
  const { setViewMode: persistGlobalViewMode } = useSettings();
  const { t } = useTranslation('common');
  const navigate = useNavigate();
  const { isPremiumRequired } = usePremiumAccess();

  const [viewMode, setNearbyViewMode] = useState<NearbyViewMode>(() => {
    if (typeof window === 'undefined') {
      return 'grid';
    }
    try {
      const savedMode = window.localStorage.getItem(NEARBY_VIEW_MODE_STORAGE_KEY);
      return isNearbyViewMode(savedMode) ? savedMode : 'grid';
    } catch { return 'grid' }
  });
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [hasRequestedNearby, setHasRequestedNearby] = useState(false);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [MapComponent, setMapComponent] = useState<MapComponentType | null>(null);
  const [premiumBlockedMode, setPremiumBlockedMode] = useState<'bubble' | null>(null);

  const request = useRef<AbortController | null>(null);
  const blocked = useRef(new Set<string>());
  const [scrollParent, setScrollParent] = useState<HTMLDivElement | null>(null);
  const [columns, setColumns] = useState(1);
  const [selectedUser, setSelectedUser] = useState<NearbyPerson | null>(null);
  const [mapError, setMapError] = useState(false);
  const [mapRetry, setMapRetry] = useState(0);
  const center = useRef<NearbyCenter | null>(null);
  const lastAttempt = useRef<'refresh' | 'more' | 'map'>('refresh');

  const [state, setState] = useAtom(globalState);
  const adsInNearbyEnabled = useMemo(() => isFeatureEnabled('ads_in_nearby'), []);

  const setViewMode = useCallback((nextMode: NearbyViewMode) => {
    startTransition(() => setNearbyViewMode(nextMode));
    persistGlobalViewMode(nextMode);
    if (typeof window !== 'undefined') {
      try { window.localStorage.setItem(NEARBY_VIEW_MODE_STORAGE_KEY, nextMode); } catch { /* Session-only view preference. */ }
    }
  }, [persistGlobalViewMode]);

  const rows = useMemo(() => nearbyRows(state.nearbyUsers, viewMode === 'list' ? 1 : columns, adsInNearbyEnabled),
    [adsInNearbyEnabled, columns, state.nearbyUsers, viewMode]);
  useEffect(() => {
    if (!scrollParent || viewMode === 'list') return;
    const measure = () => {
      const unit = parseFloat(getComputedStyle(document.documentElement).fontSize) || 17;
      const available = Math.max(0, Math.min(scrollParent.clientWidth, 80 * unit) - 3 * unit);
      const cardWidth = viewMode === 'card' ? 19.25 : 15;
      setColumns(Math.max(1, Math.floor((available + unit) / (cardWidth * unit))));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(scrollParent);
    return () => observer.disconnect();
  }, [scrollParent, viewMode]);

  useEffect(() => {
    if (viewMode !== 'map' || MapComponent) return;
    let active = true;
    setMapError(false);
    import('../features/map/Map').then(mod => {
      if (active) setMapComponent(() => mod.default);
    }).catch(() => { if (active) setMapError(true); });
    return () => { active = false; };
  }, [viewMode, MapComponent, mapRetry]);

  const cursorRef = useRef(state.nearByCursor);
  const usersRef = useRef(state.nearbyUsers);
  const fetchNearbyUsers = useCallback(async (mode: 'refresh' | 'more' | 'map', anchor?: NearbyCenter) => {
    const more = mode === 'more';
    if (more && (request.current || !cursorRef.current)) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    lastAttempt.current = mode;
    if (mode === 'refresh') center.current = null;
    if (anchor) center.current = anchor;
    const cursor = more ? cursorRef.current : null;
    setHasRequestedNearby(true);
    setLoadingMore(more);
    setLoadingUsers(!more);
    setError(null);
    try {
      const raw = await api.fetchNearbyUsers({
        limit: DEFAULT_NEARBY_LIMIT,
        cursor: cursor?.next,
        distance: cursor?.distance,
        ...center.current,
      }, controller.signal);
      if (controller.signal.aborted) return;
      const page = nearbyPage(raw, mode === 'refresh' ? [] : usersRef.current, cursor, blocked.current);
      usersRef.current = page.users;
      cursorRef.current = page.cursor;
      setState(prev => ({ ...prev, nearbyUsers: page.users, nearByCursor: page.cursor }));
    } catch {
      if (!controller.signal.aborted) setError('chat_actions.action_failed');
    } finally {
      if (request.current === controller) {
        request.current = null;
        setLoadingUsers(false);
        setLoadingMore(false);
        setIsRefreshing(false);
      }
    }
  }, [setState]);

  useEffect(() => {
    void fetchNearbyUsers('refresh');
    return () => { request.current?.abort(); request.current = null; };
  }, [fetchNearbyUsers]);

  useEffect(() => {
    const handleUserBlocked = (event: Event) => {
      const id = (event as CustomEvent<{ userId: string }>).detail?.userId;
      if (!id) return;
      blocked.current.add(id);
      const users = usersRef.current.filter(person => person.public_id !== id);
      usersRef.current = users;
      setState(prev => ({ ...prev, nearbyUsers: users }));
      setSelectedUser(prev => prev?.public_id === id ? null : prev);
    };
    window.addEventListener('userBlocked', handleUserBlocked);
    return () => window.removeEventListener('userBlocked', handleUserBlocked);
  }, [setState]);

  const handleRefresh = useCallback(() => {
    setIsRefreshing(true);
    void fetchNearbyUsers('refresh');
  }, [fetchNearbyUsers]);

  const handleMarkerClick = useCallback((user: NearbyPerson) => setSelectedUser(user), []);
  const handleMapMoveEnd = useCallback((latitude: number, longitude: number) => {
    const wrapped = longitude >= -180 && longitude <= 180 ? longitude : ((longitude + 180) % 360 + 360) % 360 - 180;
    if (!Number.isFinite(latitude) || !Number.isFinite(wrapped) || Math.abs(latitude) > 90) return;
    if (latitude === center.current?.latitude && wrapped === center.current.longitude) return;
    void fetchNearbyUsers('map', { latitude, longitude: wrapped });
  }, [fetchNearbyUsers]);

  const handleChangeViewMode = useCallback((nextMode: NearbyViewMode) => {
    const isPremiumMode = nextMode === 'bubble';
    if (isPremiumMode && isPremiumRequired) {
      setPremiumBlockedMode(nextMode);
      return;
    }
    setPremiumBlockedMode(null);
    setViewMode(nextMode);
  }, [isPremiumRequired, setViewMode]);

  useEffect(() => {
    if (!isPremiumRequired) return;
    if (viewMode === 'bubble') {
      setViewMode('grid');
    }
  }, [isPremiumRequired, setViewMode, viewMode]);

  const publishNearbyControlsState = useCallback(() => {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new CustomEvent('cv:nearby-controls-state', {
      detail: {
        viewMode,
        resultCount: state.nearbyUsers.length,
        isLoading: loadingUsers || loadingMore || isRefreshing,
        isPremiumRequired,
      },
    }));
  }, [isPremiumRequired, isRefreshing, loadingMore, loadingUsers, state.nearbyUsers.length, viewMode]);

  useEffect(() => {
    publishNearbyControlsState();
  }, [publishNearbyControlsState]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    return () => {
      window.dispatchEvent(new CustomEvent('cv:nearby-controls-state', { detail: null }));
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleControlsRequest = () => {
      publishNearbyControlsState();
    };

    window.addEventListener('cv:nearby-controls-request', handleControlsRequest);
    return () => {
      window.removeEventListener('cv:nearby-controls-request', handleControlsRequest);
    };
  }, [publishNearbyControlsState]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleViewMode = (event: Event) => {
      const mode = (event as CustomEvent<{ viewMode?: NearbyViewMode }>).detail?.viewMode;
      if (isNearbyViewMode(mode)) {
        handleChangeViewMode(mode);
      }
    };

    window.addEventListener('cv:nearby-set-view-mode', handleViewMode);
    window.addEventListener('cv:nearby-refresh', handleRefresh);

    return () => {
      window.removeEventListener('cv:nearby-set-view-mode', handleViewMode);
      window.removeEventListener('cv:nearby-refresh', handleRefresh);
    };
  }, [handleChangeViewMode, handleRefresh]);

  const isMapView = viewMode === 'map';
  const isBubbleView = viewMode === 'bubble'
  const isImmersiveView = isMapView || isBubbleView;
  const hasNearbyUsers = state.nearbyUsers.length > 0;
  const showInitialLoadingState = (!hasRequestedNearby || loadingUsers) && !error && !hasNearbyUsers;
  const showEmptyState = hasRequestedNearby && !loadingUsers && !loadingMore && !error && !hasNearbyUsers;
  const statusPanelClassName = `rounded-[30px] border p-8 text-center backdrop-blur-3xl ${theme === 'dark'
    ? 'cv-card-surface-soft border-white/10 text-zinc-400'
    : 'border-white/70 bg-white/80 text-slate-500'
    }`;
  const statusIconClassName = `mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full ${theme === 'dark'
    ? 'bg-white/[0.06] text-zinc-400'
    : 'bg-slate-100 text-slate-500'
    }`;
  const renderNearbyStatusPanel = () => {
    if (showInitialLoadingState) {
      return (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className={statusPanelClassName}
        >
          <div className={statusIconClassName}>
            <RefreshCw className="h-7 w-7 animate-spin" />
          </div>
          <h3 className={`text-lg font-semibold ${theme === 'dark' ? 'text-white' : 'text-slate-950'}`}>
            {t('nearby.loading_users')}
          </h3>
          <p className="mt-2 text-sm font-bold">
            {t('nearby.finding_people')}
          </p>
        </motion.div>
      );
    }

    if (error || (isMapView && mapError)) {
      return (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className={statusPanelClassName}
        >
          <p className="text-sm font-semibold text-red-500" role="alert">{t('chat_actions.action_failed')}</p>
          <button
            type="button"
            onClick={() => {
              if (isMapView && mapError) setMapRetry(retry => retry + 1);
              else void fetchNearbyUsers(lastAttempt.current);
            }}
            className={`mt-5 inline-flex h-11 items-center justify-center rounded-full px-5 text-[0.765rem] font-semibold normal-case tracking-normal transition-all ${theme === 'dark'
              ? 'bg-white text-slate-950 hover:bg-zinc-200'
              : 'bg-slate-950 text-white hover:bg-slate-800'
              }`}
          >
            {t('nearby.try_again')}
          </button>
        </motion.div>
      );
    }

    if (showEmptyState) {
      return (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className={statusPanelClassName}
        >
          <AnimatedEmptyState title={t('nearby.no_matches_found')} />
          <button
            type="button"
            onClick={() => {
              if (isMapView && mapError) setMapRetry(retry => retry + 1);
              else void fetchNearbyUsers(lastAttempt.current);
            }}
            className={`mt-5 inline-flex h-11 items-center justify-center rounded-full px-5 text-[0.765rem] font-semibold normal-case tracking-normal transition-all ${theme === 'dark'
              ? 'bg-white text-slate-950 hover:bg-zinc-200'
              : 'bg-slate-950 text-white hover:bg-slate-800'
              }`}
          >
            {t('nearby.refresh')}
          </button>
        </motion.div>
      );
    }

    return null;
  };
  const premiumGateCopy = useMemo(() => ({
    badge: t('premium.gate_badge', { defaultValue: 'Premium Access' }),
    title: t('premium.nearby_title', { defaultValue: 'Bubble view requires Premium' }),
    description: t('premium.nearby_description', {
      defaultValue: 'Upgrade to Premium to unlock Bubble discovery mode in Nearby.',
    }),
    highlights: [
      t('premium.nearby_highlight_1', { defaultValue: 'Unlock Bubble view' }),
      t('premium.nearby_highlight_2', { defaultValue: 'Access premium discovery surfaces' }),
    ],
    cta: t('premium.upgrade_cta', { defaultValue: 'Upgrade to Premium' }),
    dismiss: t('premium.dismiss_cta', { defaultValue: 'Maybe later' }),
    footnote: t('premium.gate_note', {
      defaultValue: 'You can manage your plan anytime from account settings.',
    }),
  }), [t]);


  return (
    <motion.div
      ref={setScrollParent}
      className={isImmersiveView ? 'relative h-full w-full overflow-hidden' : 'skyline-page-scroll w-full'}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.5, ease: 'easeOut' }}
    >
      {isMapView && (
        <div className="fixed inset-0 z-0">
          {MapComponent ? (
            <MapComponent onMarkerClick={handleMarkerClick} onMapMoveEnd={handleMapMoveEnd} />
          ) : (
            <div className={`h-full w-full ${theme === 'dark' ? 'cv-card-surface-solid' : 'bg-gray-100'}`} />
          )}
        </div>
      )}
      {isBubbleView && (
        <div className="fixed inset-0 z-0">
          <BubbleView onUserSelect={handleMarkerClick} />
        </div>
      )}

      <div className={`relative z-10 flex flex-col ${isImmersiveView ? 'h-full pointer-events-none px-2' : 'px-1 pb-8 md:px-2'}`}>
        <div className={`pointer-events-auto z-50 mx-auto w-full ${isImmersiveView ? 'max-w-5xl' : 'max-w-7xl'}`}>
          <section className="relative">
            <div className="cv-tab-bar cv-tab-bar--top -mx-1 md:-mx-2">
              <ViewTabs items={(
                  [
                    { id: 'bubble' as const, icon: Bubbles, label: t('nearby.view_bubble'), locked: isPremiumRequired },
                    { id: 'grid' as const, icon: Grid, label: t('nearby.view_grid') },
                    { id: 'list' as const, icon: List, label: t('nearby.view_list') },
                    { id: 'card' as const, icon: Square, label: t('nearby.view_card') },
                    { id: 'map' as const, icon: MapIcon, label: t('nearby.view_map') },
                  ]
                ).map(({ icon: Icon, ...item }) => ({ ...item, icon: <Icon /> }))} activeId={viewMode} onSelect={id => handleChangeViewMode(id)} label={t('app.nav.nearby')} />
            </div>
            <div className="flex min-h-[44px] items-center gap-2 px-1 pb-3 pt-3 md:px-2">
              <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto no-scrollbar">
                <span className="flex h-9 shrink-0 items-center rounded-full bg-[var(--color-brand-light-solid)] px-3.5 text-[0.765rem] font-semibold text-[var(--color-brand)]">
                  {t('nearby.people_nearby', { count: state.nearbyUsers.length })}
                </span>
              </div>
              <button
                type="button"
                onClick={handleRefresh}
                title={t('nearby.refresh')}
                aria-label={t('nearby.refresh')} disabled={isRefreshing}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--cv-surface-3)] text-[var(--cv-neutral-1)] transition-all hover:bg-[var(--cv-surface-3-hover)]"
              >
                <RefreshCw className={`h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </section>
        </div>

        {isImmersiveView && (showInitialLoadingState || showEmptyState || error || (isMapView && mapError)) && (
          <div className="pointer-events-auto mx-auto mt-3 w-full max-w-md px-1">
            {renderNearbyStatusPanel()}
          </div>
        )}

        {!isImmersiveView && (
          <div
            className="pointer-events-auto mx-auto w-full max-w-7xl px-0 pt-2 md:px-1"
            style={{ touchAction: 'pan-y', WebkitOverflowScrolling: 'touch' }}>


            <div className="w-full min-h-full p-2">
              {showInitialLoadingState || showEmptyState || (error && !hasNearbyUsers)
                ? renderNearbyStatusPanel()
                : <>
                  {scrollParent && <Virtuoso
                    key={viewMode + '-' + columns}
                    customScrollParent={scrollParent}
                    data={rows}
                    computeItemKey={(_, row) => row.key}
                    increaseViewportBy={480}
                    endReached={() => { if (!error) void fetchNearbyUsers('more'); }}
                    itemContent={(_, row) => <div className="pb-3">
                      {row.people.length ? <div
                        className={viewMode === 'list' ? 'cv-people-list' : 'cv-people-grid'}
                        data-layout={viewMode}
                        style={viewMode === 'list' ? undefined : { gridTemplateColumns: 'repeat(' + columns + ', minmax(0,1fr))' }}>
                        {row.people.map(person => <UserCard key={person.public_id} user={person}
                          viewMode={viewMode === 'list' ? 'list' : viewMode === 'card' ? 'card' : 'compact'} />)}
                      </div> : <FeatureAdCard theme={theme} placement="nearby" />}
                    </div>}
                  />}
                  {(loadingMore || loadingUsers) && <p role="status" className="py-4 text-center">{t('nearby.loading_users')}</p>}
                  {error && renderNearbyStatusPanel()}
                  {state.nearByCursor && !error && !loadingMore && !loadingUsers &&
                    <button type="button" className="cv-btn cv-btn-secondary mx-auto min-h-11" onClick={() => fetchNearbyUsers('more')}>
                      {t('nearby.load_more')}
                    </button>}
                </>}
            </div>
          </div>
        )}
      </div>

      <PremiumGateModal
        open={premiumBlockedMode !== null}
        theme={theme}
        copy={premiumGateCopy}
        onClose={() => setPremiumBlockedMode(null)}
        onUpgrade={() => {
          setPremiumBlockedMode(null);
          navigate('/premium');
        }}
      />

      {/* Profile Bottom Sheet */}
      <AnimatePresence>
        {selectedUser && (
          <>
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedUser(null)}
              className="fixed inset-0 bg-black/60 z-[100] backdrop-blur-sm"
            />

            {/* Content */}
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className={`fixed bottom-0 left-0 right-0 z-[101] max-w-4xl mx-auto ${theme === 'dark' ? 'cv-card-surface-solid border-t border-white/10' : 'bg-white'
                } rounded-t-[32px] shadow-2xl flex flex-col overflow-hidden`}
              style={{ maxHeight: '92vh', height: '92vh' }}
            >
              {/* Handle Bar */}
              <div className="flex justify-center pt-3 pb-2 cursor-pointer shrink-0" onClick={() => setSelectedUser(null)}>
                <div className={`w-12 h-1.5 rounded-full ${theme === 'dark' ? 'bg-white/20' : 'bg-gray-300'}`} />
              </div>

              {/* Header */}
              <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 dark:border-gray-800 shrink-0">
                <div className="flex flex-col">
                  <h2 className={`text-xl font-bold ${theme === 'dark' ? 'text-white' : 'text-black'}`}>
                    {selectedUser.displayname || selectedUser.username}
                  </h2>
                  <p className={`text-xs ${theme === 'dark' ? 'text-gray-500' : 'text-gray-400'}`}>
                    @{selectedUser.username}
                  </p>
                </div>
                <motion.button
                  whileHover={{ scale: 1.1 }}
                  whileTap={{ scale: 0.9 }}
                  onClick={() => setSelectedUser(null)}
                  aria-label={t('app.close')}
                  className={`grid size-11 place-items-center rounded-full ${theme === 'dark' ? 'bg-white/5 hover:bg-white/10' : 'bg-gray-100 hover:bg-gray-200'}`}
                >
                  <X className={`w-5 h-5 ${theme === 'dark' ? 'text-white' : 'text-black'}`} />
                </motion.button>
              </div>

              {/* Profile Screen Embed */}
              <div
                className="flex-1 overflow-y-auto pb-32"
                style={{ WebkitOverflowScrolling: 'touch' }}
              >
                <ProfileScreen
                  inline={true}
                  isEmbed={true}
                  username={selectedUser.username}
                />
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </motion.div>
  );
};

export default NearbyScreen;
