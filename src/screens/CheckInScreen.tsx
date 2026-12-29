import AnimatedEmptyState from '@/components/ui/AnimatedEmptyState';
import ViewTabs from '@/components/ui/ViewTabs';
import { Sheet } from '@/components/ui/Interface';
import { useState, useEffect, useCallback, useMemo, startTransition } from 'react';
import { ChevronRight, MapPinPlus, Globe, RefreshCw } from 'lucide-react';
import CheckInTagPicker from '@/features/checkin/CheckInTagPicker';
import { useNavigate, useLocation } from '@/router';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../contexts/ThemeContext';
import { useApp } from '../contexts/AppContext';
import CreatePost from '../features/post/CreatePost';
import { avatarURL } from '../helpers/helpers';
import Post from '../features/post/Post';
import { PostSkeleton } from '../features/post/Flows';
import GameMap, { type GameMarkerContent } from '../features/map/Map/game/GameMap';
import { Virtuoso } from 'react-virtuoso';
import { useCheckIns, type CheckInArea } from '@/state/checkins';
import { useAuth } from '@/contexts/AuthContext';
import type { ApiPost } from '@/features/post/Post';

export default function CheckInScreen() {
    const { user } = useAuth();
    return <AccountCheckIns key={user?.public_id ?? user?.id} />;
}

function checkInPoint(post: ApiPost): [number, number] | null {
    const point = post.location;
    return point && Number.isFinite(point.latitude) && Number.isFinite(point.longitude)
        && Math.abs(point.latitude) <= 90 && Math.abs(point.longitude) <= 180
        ? [point.latitude, point.longitude] : null;
}

function AccountCheckIns() {
    const { theme } = useTheme();
    const dark = theme === 'dark';
    const navigate = useNavigate();
    const location = useLocation();
    const { t } = useTranslation('common');
    const { data: appData, defaultLanguage } = useApp();
    const checkinTags = useMemo(() => (appData?.checkin_tag_types ?? []).filter(tag => tag.is_visible !== false), [appData?.checkin_tag_types]);

    const [selectedTags, setSelectedTags] = useState<string[]>([]);
    const [area, setArea] = useState<CheckInArea | null>(null);
    const [scrollParent, setScrollParent] = useState<HTMLDivElement | null>(null);
    const [mapCenter, setMapCenter] = useState<[number, number] | null>(null);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [checkInViewMode, setCheckInViewMode] = useState<'map' | 'list'>('list');
    const { items: posts, isLoading: loading, error, refresh: fetchCheckIns, isLoadingMore,
        hasMore, loadMore, retry } = useCheckIns(area);

    const selectView = useCallback((view: 'map' | 'list') => {
        if (view === 'list') setMapCenter(null);
        setCheckInViewMode(view);
    }, []);

    const searchArea = () => {
        if (!mapCenter) return;
        setArea({ latitude: mapCenter[0], longitude: mapCenter[1], radius_m: 25000 });
        setMapCenter(null);
    };

    const handleRefresh = useCallback(() => {
        void fetchCheckIns();
    }, [fetchCheckIns]);

    const handleOpenCreate = useCallback(() => {
        setSelectedTags([]);
        setIsModalOpen(true);
    }, []);

    const handleCloseCreate = useCallback(() => setIsModalOpen(false), []);

    const handleProfileClick = useCallback((username: string) => {
        const returnTo = `${location.pathname}${location.search}`;
        navigate(`/${username}`, { state: { returnTo } });
    }, [navigate, location.pathname, location.search]);

    const handleCheckinClick = useCallback((postId: string) => {
        const returnTo = `${location.pathname}${location.search}`;
        navigate(`/checkin/${postId}`, { state: { returnTo } });
    }, [navigate, location.pathname, location.search]);

    const publishCheckInControlsState = useCallback(() => {
        if (typeof window === 'undefined') return;
        window.dispatchEvent(new CustomEvent('cv:checkin-controls-state', {
            detail: {
                viewMode: checkInViewMode,
                resultCount: posts.length,
                isLoading: loading,
            },
        }));
    }, [checkInViewMode, loading, posts.length]);

    useEffect(() => {
        publishCheckInControlsState();
    }, [publishCheckInControlsState]);

    useEffect(() => {
        if (typeof window === 'undefined') return;
        return () => {
            window.dispatchEvent(new CustomEvent('cv:checkin-controls-state', { detail: null }));
        };
    }, []);

    useEffect(() => {
        if (typeof window === 'undefined') return;

        const handleControlsRequest = () => {
            publishCheckInControlsState();
        };

        window.addEventListener('cv:checkin-controls-request', handleControlsRequest);
        return () => {
            window.removeEventListener('cv:checkin-controls-request', handleControlsRequest);
        };
    }, [publishCheckInControlsState]);

    useEffect(() => {
        if (typeof window === 'undefined') return;

        const handleViewMode = (event: Event) => {
            const viewMode = (event as CustomEvent<{ viewMode?: 'map' | 'list' }>).detail?.viewMode;
            if (viewMode === 'map' || viewMode === 'list') {
                startTransition(() => selectView(viewMode));
            }
        };

        window.addEventListener('cv:checkin-set-view-mode', handleViewMode);
        window.addEventListener('cv:checkin-open-create', handleOpenCreate);
        window.addEventListener('cv:checkin-refresh', handleRefresh);

        return () => {
            window.removeEventListener('cv:checkin-set-view-mode', handleViewMode);
            window.removeEventListener('cv:checkin-open-create', handleOpenCreate);
            window.removeEventListener('cv:checkin-refresh', handleRefresh);
        };
    }, [handleOpenCreate, handleRefresh, selectView]);


    const isMapView = checkInViewMode === 'map';
    const firstPoint = posts.map(checkInPoint).find(point => point != null);
    const center: [number, number] | undefined = area ? [area.latitude, area.longitude] : firstPoint ?? undefined;

    const checkInMarkerContent = useCallback((p: ApiPost): GameMarkerContent => ({
        imageUrl: avatarURL(p.author, 'thumbnail'),
        label: p?.author?.username,
        variant: 'pokestop',
    }), []);
    const checkInMarkerId = useCallback((p: ApiPost): string => String(p.public_id || p.id), []);
    const handleCheckInMarkerClick = useCallback((p: ApiPost) => {
        handleCheckinClick(checkInMarkerId(p));
    }, [handleCheckinClick, checkInMarkerId]);

    const mapContent = (
        <GameMap
            locations={posts}
            getMarkerId={checkInMarkerId}
            getMarkerCoords={checkInPoint}
            getMarkerContent={checkInMarkerContent}
            onMarkerClick={handleCheckInMarkerClick}
            initialCenter={center}
            onMapMoveEnd={(lat, lng) => setMapCenter([lat, ((lng + 540) % 360) - 180])}
        />
    );

    return (
        <div ref={setScrollParent} className={`relative ${isMapView ? 'h-full overflow-hidden' : 'skyline-page-scroll'} w-full font-sans ${dark ? 'text-white' : 'text-slate-950'}`}>
            {isMapView && (!loading || area) && (
                <div className="fixed inset-0 z-0 h-full w-full">
                    {mapContent}
                </div>
            )}

            <div className={`relative z-10 flex flex-col ${isMapView ? 'h-full pointer-events-none px-1 md:px-2' : 'px-1 pb-8 md:px-2'}`}>
                <div className="pointer-events-auto z-50 mx-auto w-full max-w-7xl">
                    <section className="relative">
                        <div className="cv-tab-bar cv-tab-bar--top cv-checkin-nav -mx-1 md:-mx-2">
                            <ViewTabs
                                items={[
                                    { id: 'map' as const, label: t('nearby.view_map') },
                                    { id: 'list' as const, label: t('nearby.view_list') },
                                ]}
                                activeId={checkInViewMode}
                                onSelect={selectView}
                                label={t('app.nav.checkin')}
                            />
                            <button type="button" className="cv-icon-button" onClick={handleRefresh} disabled={loading}
                                aria-label={t('nearby.refresh')} title={t('nearby.refresh')}>
                                <RefreshCw aria-hidden="true" className={loading ? 'motion-safe:animate-spin' : undefined} />
                            </button>
                            <button type="button" className="cv-icon-button cv-checkin-create" onClick={handleOpenCreate}
                                aria-label={t('app.nav.checkin')} title={t('app.nav.checkin')} aria-haspopup="dialog">
                                <MapPinPlus aria-hidden="true" />
                            </button>
                        </div>
                        {(area || (isMapView && mapCenter)) && (
                            <div className="flex flex-wrap justify-center gap-2 py-2">
                                {isMapView && mapCenter && (
                                    <button type="button" className="cv-btn cv-btn-secondary min-h-11" onClick={searchArea}>
                                        {t('checkins.search_here')}
                                    </button>
                                )}
                                {area && (
                                    <button type="button" className="cv-btn cv-btn-secondary min-h-11" onClick={() => setArea(null)}>
                                        {t('checkins.all')}
                                    </button>
                                )}
                            </div>
                        )}
                        {error && <div role="alert" className="cv-card-surface-solid flex flex-wrap items-center justify-between gap-2 p-3">
                            {t(error)}
                            <button type="button" className="cv-btn cv-btn-secondary min-h-11" onClick={() => void retry()}>
                                {t('nearby.try_again')}
                            </button>
                        </div>}
                        {isMapView && (loading || isLoadingMore || (!error && !posts.length)) && (
                            <p role="status" className="cv-card-surface-solid p-2">{t(loading || isLoadingMore ? 'loading' : 'checkins.empty')}</p>
                        )}
                        {isMapView && hasMore && !loading && !isLoadingMore && !error && (
                            <button type="button" className="cv-btn cv-btn-secondary min-h-11" onClick={loadMore}>{t('nearby.load_more')}</button>
                        )}
                    </section>
                </div>

                {!isMapView && (
                    <div className="pointer-events-auto mx-auto w-full max-w-2xl px-0 pt-2 md:px-1" aria-busy={loading || isLoadingMore}>
                        <button type="button" className="cv-checkin-prompt" onClick={handleOpenCreate} aria-haspopup="dialog">
                            <span className="cv-checkin-prompt-icon"><MapPinPlus aria-hidden="true" /></span>
                            <span>{t('checkins.activity_title')}</span>
                            <ChevronRight aria-hidden="true" />
                        </button>
                        {loading && [0, 1, 2].map(i => <PostSkeleton key={i} theme={dark ? 'dark' : 'light'} />)}
                        {!loading && !error && !posts.length && <AnimatedEmptyState title={t('checkins.empty')} />}
                        {scrollParent && posts.length > 0 && (
                            <Virtuoso
                                customScrollParent={scrollParent}
                                data={posts}
                                computeItemKey={(_, post) => checkInMarkerId(post)}
                                endReached={loadMore}
                                itemContent={(_, post) => (
                                    <Post post={post} onProfileClick={handleProfileClick} onPostClick={handleCheckinClick} />
                                )}
                            />
                        )}
                        {isLoadingMore && <p role="status">{t('loading')}</p>}
                        {hasMore && !loading && !isLoadingMore && !error && (
                            <button type="button" className="cv-btn cv-btn-secondary min-h-11 w-full" onClick={loadMore}>{t('nearby.load_more')}</button>
                        )}
                    </div>
                )}
            </div>

            {isModalOpen && (
                <Sheet
                    isOpen
                    onClose={handleCloseCreate}
                    title={t('app.nav.checkin')}
                    className="cv-panel-sheet cv-checkin-selector-sheet"
                    headerActions={<span className="cv-checkin-audience" title={t('create_post.audience_public_desc')}>
                        <Globe aria-hidden="true" />{t('create_post.audience_public_label')}
                    </span>}
                >
                    <CreatePost
                        postKind="checkin"
                        extras={{ tags: selectedTags }}
                        buttonText={t('create_post.submit')}
                        placeholder={t('checkins.note')}
                        allowFullScreenToggle={false}
                        compact
                        composerAttachment={checkinTags.length > 0 && (
                            <CheckInTagPicker tags={checkinTags} selected={selectedTags} onChange={setSelectedTags} language={defaultLanguage} />
                        )}
                        onPostCreated={() => {
                            setIsModalOpen(false);
                            void fetchCheckIns();
                        }}
                    />
                </Sheet>
            )}
        </div>
    );
}
