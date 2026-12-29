import AnimatedEmptyState from '@/components/ui/AnimatedEmptyState';
import React, {
    useState,
    useRef,
    useEffect,
    useCallback,
    useMemo
} from "react";
import { useAtom } from "jotai";
import { useTranslation } from 'react-i18next';
import { filterDeletedPosts, getTimelinePosts, getTimelineCursor, hasUsableTimelineCursor, withTimeout, type TimelineResponse } from '@/features/post/timelineUtils';
import { vibesStateAtom, type VibeItem as Vibe } from '@/state/vibes';
import { VibeItem } from "./VibeItem";
import NativeVibeMedia from './NativeVibeMedia';
import { api } from "../../../services/api";
import { buildSafeURL, getSafeImageURLEx } from "../../../helpers/helpers";
import { defaultServiceServerId, serviceURL } from "../../../appSettings";
import { useWebGLCoverflow } from "../../../hooks/useWebGLCoverflow";
import { Volume2, VolumeX, Loader2, Sparkles } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

function getVibe(post: ReturnType<typeof getTimelinePosts>[number]): Vibe | null {
    for (const attachment of post.attachments ?? []) {
        const file = attachment?.file as (NonNullable<typeof attachment>['file'] & {
            variants?: { image?: Record<string, { url?: string }>; video?: Record<string, { url?: string }> };
        }) | undefined;
        const isVideo = file?.mime_type?.startsWith('video/');
        if (!file || (!isVideo && !file.mime_type?.startsWith('image/'))) continue;

        const variants = isVideo ? file.variants?.video : file.variants?.image;
        const priorities = isVideo ? ['high', 'medium', 'low', 'original', 'preview'] : ['large', 'medium', 'small', 'original'];
        const serviceUri = serviceURL[defaultServiceServerId];
        const variantUrl = priorities.map(key => buildSafeURL(serviceUri, variants?.[key]?.url)).find(Boolean);
        const mediaUrl = variantUrl || buildSafeURL(serviceUri, file.url) || buildSafeURL(serviceUri, file.storage_path);
        if (!mediaUrl) continue;

        const author = post.author;
        return {
            id: String(post.public_id ?? post.id),
            mediaUrl,
            mediaType: isVideo ? 'video' : 'image',
            posterUrl: isVideo ? buildSafeURL(serviceUri, variants?.poster?.url) ?? undefined : undefined,
            username: author?.username || '',
            age: author?.age,
            date_of_birth: author?.date_of_birth,
            avatar: getSafeImageURLEx(author?.public_id, author?.avatar, 'small') ?? undefined,
            author,
        };
    }
    return null;
}

function VibesCanvas({ vibes, isMuted, onIndexChange, onMediaState }: {
    vibes: Vibe[];
    isMuted: boolean;
    onIndexChange: (index: number) => void;
    onMediaState: (loading: boolean, failed?: boolean) => void;
}) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    useWebGLCoverflow({ canvasRef, vibes, onActiveIndexChange: onIndexChange, isMuted, onActiveMediaLoadingChange: onMediaState });
    return <canvas ref={canvasRef} className="absolute inset-0 h-full w-full touch-none" />;
}

const VibesGL: React.FC = () => {
    const { t } = useTranslation('common');
    const initialLoadStarted = useRef(false);
    const [feedState, setFeedState] = useAtom(vibesStateAtom);

    const [activeIndex, setActiveIndex] = useState(0);
    const isMounted = useRef(false);
    useEffect(() => {
        isMounted.current = true;
        return () => { isMounted.current = false; };
    }, []);

    const isLoading = feedState.isLoading;
    const hasMore = feedState.hasMore;

    const vibes = useMemo(() => feedState.items ?? [], [feedState.items]);
    const [isMuted, setIsMuted] = useState(true);
    const [useNativeMedia, setUseNativeMedia] = useState(false);
    const [mediaAttempt, setMediaAttempt] = useState(0);

    // Refs for safe fetching
    const cursorRef = useRef(feedState.cursor);
    const hasMoreRef = useRef(feedState.hasMore);
    const isFetchingRef = useRef(false);

    useEffect(() => {
        cursorRef.current = feedState.cursor;
    }, [feedState.cursor]);

    useEffect(() => {
        hasMoreRef.current = hasMore;
    }, [hasMore]);

    // FETCH FUNCTION
    const fetchVibesFromAPI = useCallback(
        async (loadMore = false) => {
            if (isFetchingRef.current) return;
            if (loadMore && !hasMoreRef.current) return;

            try {
                isFetchingRef.current = true;
                if (!loadMore) {
                    setFeedState(prev => ({ ...prev, isLoading: true, error: null }));
                } else {
                    setFeedState(prev => ({ ...prev, isLoadingMore: true, error: null }));
                }

                let cursor = loadMore ? String(cursorRef.current ?? '') : '';
                let nextCursor: string | number | null;
                let incomingVibes: Vibe[];
                const visited = new Set<string>();
                // The public feed can contain entire pages of text-only posts.
                do {
                    visited.add(cursor);
                    const response = await withTimeout(api.fetchVibes({ limit: 15, cursor }) as Promise<TimelineResponse>, 12000);
                    if (!isMounted.current) return;
                    incomingVibes = filterDeletedPosts(getTimelinePosts(response)).flatMap(post => {
                        const vibe = getVibe(post);
                        return vibe ? [vibe] : [];
                    });
                    const next = getTimelineCursor(response);
                    nextCursor = hasUsableTimelineCursor(next) && !visited.has(String(next)) ? next : null;
                    cursor = String(nextCursor ?? '');
                } while (!incomingVibes.length && nextCursor !== null);
                const hasMorePosts = nextCursor !== null;

                setFeedState(prev => {
                    if (!loadMore) {
                        return {
                            ...prev,
                            items: incomingVibes,
                            cursor: nextCursor ?? null,
                            hasMore: hasMorePosts,
                            isLoading: false,
                            isLoadingMore: false
                        };
                    }

                    const existingIds = new Set(prev.items.map((v: any) => v.id));
                    const filtered = incomingVibes.filter((v: any) => !existingIds.has(v.id));

                    return {
                        ...prev,
                        items: [...prev.items, ...filtered],
                        cursor: nextCursor ?? null,
                        hasMore: hasMorePosts,
                        isLoadingMore: false
                    };
                });

                cursorRef.current = nextCursor ?? null;
                hasMoreRef.current = hasMorePosts;
                
            } catch (err) {
                if (!isMounted.current) return;
                console.error("fetchVibes error:", err);
                setFeedState(prev => ({
                    ...prev,
                    error: 'vibes_error',
                    isLoading: false,
                    isLoadingMore: false
                }));
            } finally {
                isFetchingRef.current = false;
            }
        },
        [setFeedState]
    );

    // An empty response is a completed request, not a reason to fetch again.
    useEffect(() => {
        if (initialLoadStarted.current) return;
        initialLoadStarted.current = true;
        if (feedState.items.length === 0) {
            void fetchVibesFromAPI(false);
        } else if (feedState.isLoading) {
            setFeedState(prev => ({ ...prev, isLoading: false }));
        }
    }, [fetchVibesFromAPI, feedState.items.length, feedState.isLoading, setFeedState]);

    // Infinite Scroll
    useEffect(() => {
        // Trigger load more when we reach the last 5 items
        if (!feedState.error && vibes.length > 0 && hasMoreRef.current && activeIndex >= vibes.length - 5) {
            fetchVibesFromAPI(true);
        }
    }, [activeIndex, vibes.length, feedState.cursor, feedState.error, fetchVibesFromAPI]);

    const [mediaState, setMediaState] = useState({ loading: false, failed: false });
    const handleMediaState = useCallback((loading: boolean, failed = false) => {
        setMediaState(previous => previous.loading === loading && previous.failed === failed ? previous : { loading, failed });
    }, []);

    const handleCanvasState = useCallback((loading: boolean, failed = false) => {
        if (failed) setUseNativeMedia(true);
        handleMediaState(loading && !failed);
    }, [handleMediaState]);
    const stepNative = useCallback((direction: number) => {
        setActiveIndex(index => Math.min(vibes.length - 1, Math.max(0, index + direction)));
    }, [vibes.length]);

    const currentVibe = useMemo(() => vibes[activeIndex], [vibes, activeIndex]);

    return (
        <div
            className="relative h-full min-h-64 w-full overflow-hidden bg-black"
            style={{ cursor: "grab" }}
        >
            <AnimatePresence>
                {(isLoading || (vibes.length > 0 && mediaState.loading)) && (
                    <motion.div 
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        role="status" className="absolute inset-0 z-50 flex items-center justify-center text-white bg-black/60 backdrop-blur-md pointer-events-none"
                    >
                        <div className="flex flex-col items-center">
                            <div className="relative">
                                <Loader2 className="w-12 h-12 text-white/20 animate-spin" />
                                <Sparkles className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-5 h-5 text-white animate-pulse" />
                            </div>
                            <p className="mt-6 text-[0.882rem] font-bold tracking-widest normal-case opacity-80">{t('discovery.loading_vibes')}</p>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {!isLoading && (vibes.length === 0 || mediaState.failed) && (
                <div className="absolute inset-0 z-10 flex flex-col items-center justify-center text-white bg-black">
                    <AnimatedEmptyState inverse title={t(mediaState.failed && currentVibe ? 'discovery.media_error' : feedState.error ? 'discovery.vibes_error' : 'discovery.empty_vibes')} description={!feedState.error && vibes.length === 0 ? t('discovery.empty_vibes_description') : undefined}>
                      {(feedState.error || mediaState.failed) && <button type="button" className="min-h-11 rounded-xl bg-white/10 px-5 py-3 text-white" onClick={() => {
                          handleMediaState(false);
                          if (currentVibe) setMediaAttempt(value => value + 1);
                          else void fetchVibesFromAPI(false);
                      }}>{t('emoticons.retry')}</button>}
                    </AnimatedEmptyState>
                </div>
            )}

            {currentVibe?.mediaType === 'video' && <div className="absolute top-6 right-6 z-20 flex gap-3">
                <button
                    onClick={() => setIsMuted(m => !m)}
                    className="p-3 bg-black/40 hover:bg-black/60 rounded-full text-white backdrop-blur-xl border border-white/10 transition-all active:scale-90"
                    aria-label={t(isMuted ? 'chat_actions.unmute' : 'chat_actions.mute')}
                >
                    {isMuted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
                </button>
            </div>}

            {currentVibe && feedState.error && !mediaState.failed && (
                <button type="button" className="absolute left-4 top-6 z-20 min-h-11 rounded-full bg-black/65 px-4 text-white"
                    onClick={() => void fetchVibesFromAPI(true)}>{t('emoticons.retry')}</button>
            )}

            {useNativeMedia ? currentVibe && (
                <NativeVibeMedia vibe={currentVibe} attempt={mediaAttempt} isMuted={isMuted}
                    canGoBack={activeIndex > 0} canGoForward={activeIndex < vibes.length - 1 || Boolean(feedState.error && hasMore)}
                    onStep={direction => {
                        if (direction > 0 && activeIndex === vibes.length - 1 && feedState.error && hasMore) void fetchVibesFromAPI(true);
                        else if (vibes[activeIndex + direction]) { handleMediaState(false); stepNative(direction); }
                    }} onMediaState={handleMediaState} />
            ) : <VibesCanvas vibes={vibes} isMuted={isMuted} onIndexChange={setActiveIndex} onMediaState={handleCanvasState} />}
            {currentVibe && !mediaState.failed && <VibeItem key={currentVibe.id} vibe={currentVibe} />}
        </div >
    );
};

export default VibesGL;
