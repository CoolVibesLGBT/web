import { Virtuoso } from 'react-virtuoso';
import { nearbyPage, nearbyRows, type NearbyCenter, type NearbyPage, type NearbyPerson } from '@/features/discovery/nearbyData';
import AnimatedEmptyState from '@/components/ui/AnimatedEmptyState';
import ViewTabs from '@/components/ui/ViewTabs';
import { Sheet } from '@/components/ui/Interface';
import RouteLoader from '@/components/ui/RouteLoader';
import { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from 'react';
import { Grid, List, Square, RefreshCw, Map as MapIcon } from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';
import type { ReactionChange } from '@/features/profile/UserCard/ActionBar';
import { UserCard } from '../features/profile/UserCard';
import { api } from '../services/api';
import { useTranslation } from 'react-i18next';

import { lazyView } from '@/router/lazyView';
import FeatureAdCard from '@/components/ads/FeatureAdCard';
import { isFeatureEnabled } from '@/config/featureFlags';

const ProfileScreen = lazyView(() => import('./ProfileScreen'));

type MapComponentType = typeof import('../features/map/Map').default;

type NearbyRequest = 'refresh' | 'more' | 'map';
type NearbyViewMode = 'grid' | 'list' | 'card' | 'map';

const DEFAULT_NEARBY_LIMIT = 50;
const NEARBY_VIEW_MODE_STORAGE_KEY = 'nearbyViewMode';
const NEARBY_VIEW_MODES: NearbyViewMode[] = ['grid', 'list', 'card', 'map'];

const isNearbyViewMode = (value: unknown): value is NearbyViewMode => (
  typeof value === 'string' && (NEARBY_VIEW_MODES as string[]).includes(value)
);

const NearbyScreen: React.FC = () => {
  const { theme } = useTheme();
  const { t } = useTranslation('common');

  const [viewMode, setViewMode] = useState<NearbyViewMode>(() => {
    if (typeof window === 'undefined') {
      return 'grid';
    }
    try {
      const savedMode = window.localStorage.getItem(NEARBY_VIEW_MODE_STORAGE_KEY) ?? window.localStorage.getItem('viewMode');
      return isNearbyViewMode(savedMode) ? savedMode : 'grid';
    } catch { return 'grid' }
  });
  const [hasRequestedNearby, setHasRequestedNearby] = useState(false);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [failedRequest, setFailedRequest] = useState<NearbyRequest | null>(null);
  const [MapComponent, setMapComponent] = useState<MapComponentType | null>(null);

  const request = useRef<AbortController | null>(null);
  const blocked = useRef(new Set<string>());
  const [scrollParent, setScrollParent] = useState<HTMLDivElement | null>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const [columns, setColumns] = useState(1);
  const [selectedUser, setSelectedUser] = useState<NearbyPerson | null>(null);
  const [mapError, setMapError] = useState(false);
  const [mapRetry, setMapRetry] = useState(0);
  const center = useRef<NearbyCenter | null>(null);

  const [results, setResults] = useState<NearbyPage>({ users: [], cursor: null });
  const latest = useRef(results);
  const updateResults = useCallback((page: NearbyPage) => {
    latest.current = page;
    setResults(page);
  }, []);
  const adsInNearbyEnabled = useMemo(() => isFeatureEnabled('ads_in_nearby'), []);

  useEffect(() => {
    try {
      window.localStorage.setItem(NEARBY_VIEW_MODE_STORAGE_KEY, viewMode);
      window.localStorage.removeItem('viewMode');
    } catch { /* Session-only view preference. */ }
  }, [viewMode]);

  const isMapView = viewMode === 'map';
  const rowSize = viewMode === 'list' ? 1 : columns;
  const rows = useMemo(() => isMapView ? [] : nearbyRows(results.users, rowSize, adsInNearbyEnabled),
    [adsInNearbyEnabled, isMapView, rowSize, results.users]);


  // Size virtual rows from the actual results area, including sidebars and text zoom.
  useLayoutEffect(() => {
    if (scrollParent) scrollParent.scrollTop = 0;
    const container = resultsRef.current;
    if (!container || viewMode === 'list') return;
    const measure = () => {
      const style = getComputedStyle(container);
      const gap = parseFloat(style.columnGap) || 0;
      const unit = parseFloat(style.fontSize);
      // A compact card still needs three 44px action targets.
      const minWidth = viewMode === 'card' ? 16 * unit : Math.max(144, 9 * unit);
      setColumns(Math.max(1, Math.floor((container.clientWidth + gap) / (minWidth + gap))));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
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

  // A response requested before a reaction was confirmed must not undo it.
  const changedDuringFetch = useRef(new Map<string, string>());
  const handleReaction = useCallback<ReactionChange>((id, reaction) => {
    if (request.current) changedDuringFetch.current.set(id, reaction);
    const users = latest.current.users.map(person => person.public_id === id ? { ...person, viewer_reaction: reaction } : person);
    updateResults({ ...latest.current, users });
  }, [updateResults]);

  const fetchNearbyUsers = useCallback(async (mode: NearbyRequest, anchor?: NearbyCenter) => {
    const more = mode === 'more';
    if (more && (request.current || !latest.current.cursor)) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    changedDuringFetch.current.clear();
    if (mode === 'refresh') center.current = null;
    if (anchor) center.current = anchor;
    const cursor = more ? latest.current.cursor : null;
    setHasRequestedNearby(true);
    setLoadingMore(more);
    setLoadingUsers(!more);
    setFailedRequest(null);
    try {
      const raw = await api.fetchNearbyUsers({
        limit: DEFAULT_NEARBY_LIMIT,
        cursor: cursor?.next,
        distance: cursor?.distance,
        ...center.current,
      }, controller.signal);
      if (controller.signal.aborted) return;
      const page = nearbyPage(raw, mode === 'refresh' ? [] : latest.current.users, cursor, blocked.current);
      if (changedDuringFetch.current.size) {
        page.users = page.users.map(person => {
          const reaction = changedDuringFetch.current.get(person.public_id);
          return reaction === undefined ? person : { ...person, viewer_reaction: reaction };
        });
      }
      updateResults(page);
    } catch {
      if (!controller.signal.aborted) setFailedRequest(mode);
    } finally {
      if (request.current === controller) {
        request.current = null;
        setLoadingUsers(false);
        setLoadingMore(false);
      }
    }
  }, [updateResults]);

  useEffect(() => {
    void fetchNearbyUsers('refresh');
    return () => { request.current?.abort(); request.current = null; };
  }, [fetchNearbyUsers]);

  useEffect(() => {
    const handleUserBlocked = (event: Event) => {
      const id = (event as CustomEvent<{ userId: string }>).detail?.userId;
      if (!id) return;
      blocked.current.add(id);
      const users = latest.current.users.filter(person => person.public_id !== id);
      updateResults({ ...latest.current, users });
      setSelectedUser(prev => prev?.public_id === id ? null : prev);
    };
    window.addEventListener('userBlocked', handleUserBlocked);
    return () => window.removeEventListener('userBlocked', handleUserBlocked);
  }, [updateResults]);

  const handleRefresh = useCallback(() => {
    void fetchNearbyUsers('refresh');
  }, [fetchNearbyUsers]);

  const handleMarkerClick = useCallback((user: NearbyPerson) => setSelectedUser(user), []);
  const handleMapMoveEnd = useCallback((latitude: number, longitude: number) => {
    const wrapped = longitude >= -180 && longitude <= 180 ? longitude : ((longitude + 180) % 360 + 360) % 360 - 180;
    if (!Number.isFinite(latitude) || !Number.isFinite(wrapped) || Math.abs(latitude) > 90) return;
    if (latitude === center.current?.latitude && wrapped === center.current.longitude) return;
    void fetchNearbyUsers('map', { latitude, longitude: wrapped });
  }, [fetchNearbyUsers]);

  const publishNearbyControlsState = useCallback(() => {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new CustomEvent('cv:nearby-controls-state', {
      detail: {
        viewMode,
        resultCount: results.users.length,
        isLoading: loadingUsers || loadingMore,
      },
    }));
  }, [loadingMore, loadingUsers, results.users.length, viewMode]);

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
        setViewMode(mode);
      }
    };

    window.addEventListener('cv:nearby-set-view-mode', handleViewMode);
    window.addEventListener('cv:nearby-refresh', handleRefresh);

    return () => {
      window.removeEventListener('cv:nearby-set-view-mode', handleViewMode);
      window.removeEventListener('cv:nearby-refresh', handleRefresh);
    };
  }, [setViewMode, handleRefresh]);

  const hasNearbyUsers = results.users.length > 0;
  const loading = !hasRequestedNearby || loadingUsers || loadingMore;
  const failedMap = isMapView && mapError;
  const loadingMap = isMapView && !MapComponent && !mapError;
  const showFooterError = failedRequest === 'more';
  const status = failedRequest || failedMap ? (
    <div className="cv-discovery-status">
      <p role="alert">{t('chat_actions.action_failed')}</p>
      <button type="button" className="cv-btn cv-btn-secondary" onClick={() => {
        if (failedMap) setMapRetry(retry => retry + 1);
        else if (failedRequest) void fetchNearbyUsers(failedRequest);
      }}>{t('nearby.try_again')}</button>
    </div>
  ) : loadingMap || (!hasNearbyUsers && loading) ? <RouteLoader /> : !hasNearbyUsers ? (
    <AnimatedEmptyState compact={isMapView} title={t('chat_actions.no_people')}>
      <button type="button" className="cv-btn cv-btn-secondary" onClick={handleRefresh}>
        {t('nearby.refresh')}
      </button>
    </AnimatedEmptyState>
  ) : null;

  return (
    <div ref={setScrollParent} className={isMapView ? 'relative h-full overflow-hidden' : 'skyline-page-scroll'}>
      {isMapView && (
        <div className="fixed inset-0 z-0">
          {MapComponent && <MapComponent locations={results.users} onMarkerClick={handleMarkerClick} onMapMoveEnd={handleMapMoveEnd} />}
        </div>
      )}

      <div className="cv-tab-bar cv-tab-bar--top">
        <ViewTabs<NearbyViewMode> items={[
          { id: 'grid', icon: <Grid />, label: t('nearby.view_grid') },
          { id: 'list', icon: <List />, label: t('nearby.view_list') },
          { id: 'map', icon: <MapIcon />, label: t('nearby.view_map') },
          { id: 'card', icon: <Square />, label: t('nearby.view_card') },
        ]} activeId={viewMode} onSelect={setViewMode} label={t('app.nav.nearby')} />
      </div>

      <div className="cv-discovery-panel" data-immersive={isMapView || undefined}>
        {hasNearbyUsers && !failedMap && (!failedRequest || showFooterError) && (
          <div className="cv-discovery-summary">
            <span role="status">{loadingUsers ? t('nearby.loading_users') : t('nearby.people_nearby', { count: results.users.length })}</span>
            <button type="button" className="cv-icon-button" onClick={handleRefresh}
              title={t('nearby.refresh')} aria-label={t('nearby.refresh')} disabled={loading}>
              <RefreshCw aria-hidden="true" className={loadingUsers ? 'motion-safe:animate-spin' : undefined} />
            </button>
          </div>
        )}

        {isMapView ? (
          status && <div className="cv-discovery-overlay">{status}</div>
        ) : (
          <div ref={resultsRef} className="cv-people-results" data-layout={viewMode}>
            {!showFooterError && status}
            {hasNearbyUsers && scrollParent && (
              <Virtuoso
                key={viewMode + '-' + rowSize}
                customScrollParent={scrollParent}
                data={rows}
                computeItemKey={(_, row) => row.key}
                increaseViewportBy={480}
                endReached={() => { if (!failedRequest) void fetchNearbyUsers('more'); }}
                itemContent={(_, row) => (
                  <div className="cv-people-row">
                    {row.people.length ? (
                      <div className={viewMode === 'list' ? 'cv-people-list' : 'cv-people-grid'}
                        data-layout={viewMode}
                        style={viewMode === 'list' ? undefined : { gridTemplateColumns: 'repeat(' + columns + ', minmax(0,1fr))' }}>
                        {row.people.map(person => (
                          <UserCard key={person.public_id} user={person} onReactionChange={handleReaction}
                            viewMode={viewMode === 'list' ? 'list' : viewMode === 'card' ? 'card' : 'compact'} />
                        ))}
                      </div>
                    ) : <FeatureAdCard theme={theme} placement="nearby" />}
                  </div>
                )}
              />
            )}
            {showFooterError && status}
            {loadingMore && <p role="status" className="py-4 text-center">{t('nearby.loading_users')}</p>}
            {results.cursor && !failedRequest && !loading && (
              <div className="cv-discovery-status">
                <button type="button" className="cv-btn cv-btn-secondary" onClick={() => fetchNearbyUsers('more')}>
                  {t('nearby.load_more')}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {selectedUser && (
        <Sheet isOpen className="cv-panel-sheet cv-profile-preview" onClose={() => setSelectedUser(null)}
          title={selectedUser.displayname || selectedUser.username}>
          <ProfileScreen inline isEmbed username={selectedUser.username} />
        </Sheet>
      )}
    </div>
  );
};

export default NearbyScreen;
