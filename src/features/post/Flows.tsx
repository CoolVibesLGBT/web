import AnimatedEmptyState from '@/components/ui/AnimatedEmptyState';
import { Link } from '@/router';
import React, { useState, useEffect, useLayoutEffect, useCallback, useRef, useMemo, type CSSProperties } from 'react';
import { Virtuoso } from 'react-virtuoso';
import { useSettings } from '@/contexts/SettingsContext';
import { motion } from 'framer-motion';
import { useTheme } from '../../contexts/ThemeContext';
import Post from './Post';
import type { ApiPost as PostComponentApiPost } from './Post';
import { api } from '../../services/api';
import { RefreshCw, AlertCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAtom, useSetAtom } from 'jotai';
import { flowsStateAtom } from '@/state/flows';
import FeatureAdCard from '@/components/ads/FeatureAdCard';
import { isFeatureEnabled } from '@/config/featureFlags';
import {
  filterDeletedPosts,
  getTimelineCursor,
  getTimelinePosts,
  hasUsableTimelineCursor,
  type TimelineResponse,
  withTimeout,
} from '@/features/post/timelineUtils';

// Shimmer styles - defined once globally
if (typeof document !== 'undefined' && !document.getElementById('skeleton-shimmer-styles')) {
  const style = document.createElement('style');
  style.id = 'skeleton-shimmer-styles';
  style.textContent = `
    @keyframes shimmer {
      0% {
        background-position: -200% 0;
      }
      100% {
        background-position: 200% 0;
      }
    }
    .shimmer-animation {
      animation: shimmer 1.5s infinite linear;
    }
  `;
  document.head.appendChild(style);
}

// Post Skeleton Component - exported for use in other components
export const PostSkeleton: React.FC<{ theme: 'dark' | 'light' }> = ({ theme }) => {
  return (
    <div className={`${theme === 'dark' ? 'bg-black' : 'bg-white'}`}>

      {/* Header */}
      <div className="px-4 py-3 flex items-center justify-between">
        <div className="flex items-center space-x-3">
          {/* Avatar */}
          <div className={`w-10 h-10 rounded-full overflow-hidden ${theme === 'dark' ? 'bg-gray-900/70' : 'bg-gray-200'
            }`}>
            <div className="w-full h-full shimmer-animation"
              style={{
                background: theme === 'dark'
                  ? 'linear-gradient(90deg, rgba(17,24,39,0.5) 0%, rgba(31,41,55,0.8) 50%, rgba(17,24,39,0.5) 100%)'
                  : 'linear-gradient(90deg, #e5e7eb 0%, #d1d5db 50%, #e5e7eb 100%)',
                backgroundSize: '200% 100%'
              }} />
          </div>

          {/* Username and timestamp */}
          <div className="space-y-2">
            <div className={`h-4 w-32 rounded overflow-hidden ${theme === 'dark' ? 'bg-gray-900/70' : 'bg-gray-200'
              }`}>
              <div className="w-full h-full shimmer-animation"
                style={{
                  background: theme === 'dark'
                    ? 'linear-gradient(90deg, rgba(17,24,39,0.5) 0%, rgba(31,41,55,0.8) 50%, rgba(17,24,39,0.5) 100%)'
                    : 'linear-gradient(90deg, #e5e7eb 0%, #d1d5db 50%, #e5e7eb 100%)',
                  backgroundSize: '200% 100%'
                }} />
            </div>
            <div className={`h-3 w-24 rounded overflow-hidden ${theme === 'dark' ? 'bg-gray-900/70' : 'bg-gray-200'
              }`}>
              <div className="w-full h-full shimmer-animation"
                style={{
                  background: theme === 'dark'
                    ? 'linear-gradient(90deg, rgba(17,24,39,0.5) 0%, rgba(31,41,55,0.8) 50%, rgba(17,24,39,0.5) 100%)'
                    : 'linear-gradient(90deg, #e5e7eb 0%, #d1d5db 50%, #e5e7eb 100%)',
                  backgroundSize: '200% 100%'
                }} />
            </div>
          </div>
        </div>

        {/* Menu button */}
        <div className={`w-8 h-8 rounded-full overflow-hidden ${theme === 'dark' ? 'bg-gray-900/70' : 'bg-gray-200'
          }`}>
          <div className="w-full h-full shimmer-animation"
            style={{
              background: theme === 'dark'
                ? 'linear-gradient(90deg, rgba(17,24,39,0.5) 0%, rgba(31,41,55,0.8) 50%, rgba(17,24,39,0.5) 100%)'
                : 'linear-gradient(90deg, #e5e7eb 0%, #d1d5db 50%, #e5e7eb 100%)',
              backgroundSize: '200% 100%'
            }} />
        </div>
      </div>

      {/* Content */}
      <div className="px-4 pb-3 space-y-3">
        {/* Text lines */}
        <div className="space-y-2">
          <div className={`h-4 w-full rounded overflow-hidden ${theme === 'dark' ? 'bg-gray-900/70' : 'bg-gray-200'
            }`}>
            <div className="w-full h-full shimmer-animation"
              style={{
                background: theme === 'dark'
                  ? 'linear-gradient(90deg, rgba(17,24,39,0.5) 0%, rgba(31,41,55,0.8) 50%, rgba(17,24,39,0.5) 100%)'
                  : 'linear-gradient(90deg, #e5e7eb 0%, #d1d5db 50%, #e5e7eb 100%)',
                backgroundSize: '200% 100%'
              }} />
          </div>
          <div className={`h-4 w-5/6 rounded overflow-hidden ${theme === 'dark' ? 'bg-gray-900/70' : 'bg-gray-200'
            }`}>
            <div className="w-full h-full shimmer-animation"
              style={{
                background: theme === 'dark'
                  ? 'linear-gradient(90deg, rgba(17,24,39,0.5) 0%, rgba(31,41,55,0.8) 50%, rgba(17,24,39,0.5) 100%)'
                  : 'linear-gradient(90deg, #e5e7eb 0%, #d1d5db 50%, #e5e7eb 100%)',
                backgroundSize: '200% 100%'
              }} />
          </div>
          <div className={`h-4 w-4/6 rounded overflow-hidden ${theme === 'dark' ? 'bg-gray-900/70' : 'bg-gray-200'
            }`}>
            <div className="w-full h-full shimmer-animation"
              style={{
                background: theme === 'dark'
                  ? 'linear-gradient(90deg, rgba(17,24,39,0.5) 0%, rgba(31,41,55,0.8) 50%, rgba(17,24,39,0.5) 100%)'
                  : 'linear-gradient(90deg, #e5e7eb 0%, #d1d5db 50%, #e5e7eb 100%)',
                backgroundSize: '200% 100%'
              }} />
          </div>
        </div>

        {/* Image placeholder */}
        <div className={`w-full h-64 rounded-2xl overflow-hidden ${theme === 'dark' ? 'bg-gray-900/70' : 'bg-gray-200'
          }`}>
          <div className="w-full h-full shimmer-animation"
            style={{
              background: theme === 'dark'
                ? 'linear-gradient(90deg, rgba(17,24,39,0.5) 0%, rgba(31,41,55,0.8) 50%, rgba(17,24,39,0.5) 100%)'
                : 'linear-gradient(90deg, #e5e7eb 0%, #d1d5db 50%, #e5e7eb 100%)',
              backgroundSize: '200% 100%'
            }} />
        </div>
      </div>

      {/* Actions */}
      <div className={`px-4 py-3 flex items-center justify-between border-t ${theme === 'dark' ? 'border-gray-800/50' : 'border-gray-100'
        }`}>
        <div className="flex items-center gap-6">
          <div className={`w-6 h-6 rounded overflow-hidden ${theme === 'dark' ? 'bg-gray-900/70' : 'bg-gray-200'
            }`}>
            <div className="w-full h-full shimmer-animation"
              style={{
                background: theme === 'dark'
                  ? 'linear-gradient(90deg, rgba(17,24,39,0.5) 0%, rgba(31,41,55,0.8) 50%, rgba(17,24,39,0.5) 100%)'
                  : 'linear-gradient(90deg, #e5e7eb 0%, #d1d5db 50%, #e5e7eb 100%)',
                backgroundSize: '200% 100%'
              }} />
          </div>
          <div className={`w-6 h-6 rounded overflow-hidden ${theme === 'dark' ? 'bg-gray-900/70' : 'bg-gray-200'
            }`}>
            <div className="w-full h-full shimmer-animation"
              style={{
                background: theme === 'dark'
                  ? 'linear-gradient(90deg, rgba(17,24,39,0.5) 0%, rgba(31,41,55,0.8) 50%, rgba(17,24,39,0.5) 100%)'
                  : 'linear-gradient(90deg, #e5e7eb 0%, #d1d5db 50%, #e5e7eb 100%)',
                backgroundSize: '200% 100%'
              }} />
          </div>
          <div className={`w-6 h-6 rounded overflow-hidden ${theme === 'dark' ? 'bg-gray-900/70' : 'bg-gray-200'
            }`}>
            <div className="w-full h-full shimmer-animation"
              style={{
                background: theme === 'dark'
                  ? 'linear-gradient(90deg, rgba(17,24,39,0.5) 0%, rgba(31,41,55,0.8) 50%, rgba(17,24,39,0.5) 100%)'
                  : 'linear-gradient(90deg, #e5e7eb 0%, #d1d5db 50%, #e5e7eb 100%)',
                backgroundSize: '200% 100%'
              }} />
          </div>
        </div>
        <div className={`w-16 h-4 rounded overflow-hidden ${theme === 'dark' ? 'bg-gray-900/70' : 'bg-gray-200'
          }`}>
          <div className="w-full h-full shimmer-animation"
            style={{
              background: theme === 'dark'
                ? 'linear-gradient(90deg, rgba(17,24,39,0.5) 0%, rgba(31,41,55,0.8) 50%, rgba(17,24,39,0.5) 100%)'
                : 'linear-gradient(90deg, #e5e7eb 0%, #d1d5db 50%, #e5e7eb 100%)',
              backgroundSize: '200% 100%'
            }} />
        </div>
      </div>
    </div>
  );
};

type ApiPost = PostComponentApiPost;
interface MemoizedPostItemProps {
  post: ApiPost;
  onPostClick: (postId: string, username: string) => void;
  onProfileClick: (username: string) => void;
  revealedPhotoKeys?: Set<string>;
}

const FeedFooter = React.memo(({ context }: any) => {
  const { theme, loadingMore, hasMore, postsLength } = context || {};
  const { t } = useTranslation('common');
  return (
    <div className="pb-32">
      {loadingMore && (
        <div className="py-8 flex justify-center items-center">
          <div className="w-8 h-8 rounded-full border-2 border-[var(--brand-color,#ec4899)] border-t-transparent animate-spin" />
        </div>
      )}
      {!hasMore && postsLength > 0 && (
        <div className={`p-8 text-center ${theme === 'dark' ? 'text-gray-400' : 'text-gray-500'}`}>
          {t('post_feed.no_more')}
        </div>
      )}
    </div>
  );
});

interface FlowsProps {
  onPostClick: (postId: string, username: string) => void;
  onProfileClick: (username: string) => void;
  scrollParentRef?: React.RefObject<HTMLDivElement | null>;
}

type FeedRowItem =
  | { kind: 'post'; id: string; post: ApiPost }
  | { kind: 'ad'; id: string };

export const FlowMasonryItem = ({
  wide,
  children,
}: {
  wide: boolean
  children: React.ReactNode
}) => {
  const itemRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const item = itemRef.current;
    const content = contentRef.current;
    if (!item || !content) return;

    let frame = 0;
    const updateSpan = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        const grid = item.parentElement;
        if (!grid) return;
        const gridStyle = window.getComputedStyle(grid);
        const rowHeight = Number.parseFloat(gridStyle.gridAutoRows) || 4;
        const rowGap = Number.parseFloat(gridStyle.rowGap) || 0;
        const height = content.getBoundingClientRect().height;
        const rowSpan = Math.max(1, Math.ceil((height + rowGap) / (rowHeight + rowGap)));
        item.style.gridRowEnd = `span ${rowSpan}`;
      });
    };

    const resizeObserver = typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(updateSpan);
    resizeObserver?.observe(content);
    window.addEventListener('resize', updateSpan);
    updateSpan();

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', updateSpan);
      resizeObserver?.disconnect();
    };
  }, []);

  return (
    <div ref={itemRef} className={`min-w-0 self-start ${wide ? 'sm:col-span-2' : ''}`}>
      <div ref={contentRef} className="pb-6 md:pb-8 [&>article]:mb-0">
        {children}
      </div>
    </div>
  );
};

const flowCardRenderStyle: CSSProperties = {
  contain: 'layout paint style',
};

const YOUTUBE_URL_PATTERN = /(?:youtube(?:-nocookie)?\.com\/(?:watch\?[^\s#]*v=|embed\/|shorts\/|live\/)|youtu\.be\/)/i;
const VIDEO_POST_KINDS = new Set(['video', 'youtube', 'youtube_video', 'youtube-video']);

const containsWideEmbedContent = (value: unknown): boolean => {
  const seen = new WeakSet<object>();

  const visit = (candidate: unknown, depth: number): boolean => {
    if (depth > 12 || candidate === null || candidate === undefined) return false;

    if (typeof candidate === 'string') {
      if (YOUTUBE_URL_PATTERN.test(candidate)) return true;
      const trimmed = candidate.trim();
      if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return false;
      try {
        return visit(JSON.parse(trimmed), depth + 1);
      } catch {
        return false;
      }
    }

    if (Array.isArray(candidate)) {
      return candidate.some((item) => visit(item, depth + 1));
    }

    if (typeof candidate !== 'object') return false;
    if (seen.has(candidate)) return false;
    seen.add(candidate);

    const record = candidate as Record<string, unknown>;
    const nodeType = typeof record.type === 'string' ? record.type.toLowerCase() : '';
    if (nodeType === 'youtube' || nodeType === 'youtube-video' || nodeType === 'youtube_video') {
      return true;
    }
    if (typeof record.videoID === 'string' && record.videoID.length > 0) {
      return true;
    }
    const oembed = record.oembed;
    if (oembed && typeof oembed === 'object') {
      const oembedType = (oembed as Record<string, unknown>).type;
      if (typeof oembedType === 'string' && ['video', 'rich'].includes(oembedType.toLowerCase())) {
        return true;
      }
    }

    return Object.values(record).some((item) => visit(item, depth + 1));
  };

  return visit(value, 0);
};

export const isWideMediaPost = (post: ApiPost): boolean => {
  const source = post as unknown as Record<string, unknown>;
  const kinds = [post.post_kind, post.type, source.kind]
    .filter((value): value is string => typeof value === 'string')
    .map((value) => value.toLowerCase());
  if (kinds.some((kind) => VIDEO_POST_KINDS.has(kind))) return true;

  const attachments = Array.isArray(post.attachments) ? post.attachments : [];
  if (attachments.some((attachment) => attachment?.file?.mime_type?.toLowerCase().startsWith('video/'))) {
    return true;
  }

  return containsWideEmbedContent(post.content);
};

/** Feed and detail use the same post renderer, permissions and API actions. */
export const CoolVibesPostCard = React.memo(({ post, onPostClick, onProfileClick, revealedPhotoKeys }: MemoizedPostItemProps) => {
  const setFeedState = useSetAtom(flowsStateAtom);
  const handleUpdate = useCallback((updatedPost: ApiPost) => {
    setFeedState(previous => ({
      ...previous,
      items: updatedPost.deleted_at
        ? previous.items.filter(item => item.public_id !== updatedPost.public_id)
        : previous.items.map(item => item.public_id === updatedPost.public_id ? updatedPost : item),
    }));
  }, [setFeedState]);
  return <div className="cv-feed-post" style={flowCardRenderStyle}>
    <Post post={post} onPostClick={onPostClick} onProfileClick={onProfileClick} revealedPhotoKeys={revealedPhotoKeys} onUpdatePost={handleUpdate} showChildren={false} loadChildren={false} defaultShowReply={false} />
  </div>;
});
CoolVibesPostCard.displayName = 'CoolVibesPostCard';

const injectFlowAds = (posts: ApiPost[], enabled: boolean, interval = 6): FeedRowItem[] => {
  const rows: FeedRowItem[] = [];
  posts.forEach((post, index) => {
    rows.push({
      kind: 'post',
      id: `post-${post.id}`,
      post,
    });
    if (enabled && (index + 1) % interval === 0) {
      rows.push({
        kind: 'ad',
        id: `ad-${index + 1}`,
      });
    }
  });
  return rows;
};

const Flows: React.FC<FlowsProps> = ({ onPostClick, onProfileClick, scrollParentRef }) => {
  const { theme } = useTheme();
  const { t } = useTranslation('common');
  const [feedState, setFeedState] = useAtom(flowsStateAtom);
  const posts = feedState.items;
  const loading = feedState.isLoading;
  const loadingMore = feedState.isLoadingMore;
  const error = feedState.error;
  const hasMore = feedState.hasMore;
  const nextCursor = feedState.cursor !== null && feedState.cursor !== undefined ? String(feedState.cursor) : '';
  const [scrollElement, setScrollElement] = useState<HTMLDivElement | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [paginationFailed, setPaginationFailed] = useState(false);
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const { settings: { blurPhotos } } = useSettings();
  const revealedPhotoKeys = useMemo(() => blurPhotos ? new Set<string>() : undefined, [blurPhotos]);
  const isMountedRef = useRef(true);
  const requestIdRef = useRef(0);
  // debug response removed

  useEffect(() => {
    if (scrollParentRef?.current) {
      setScrollElement(scrollParentRef.current);
    }
  }, [scrollParentRef]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const isRequestPendingRef = useRef(false);
  const adsInFlowsEnabled = useMemo(() => isFeatureEnabled('ads_in_flows'), []);

  // Fetch posts from API
  useEffect(() => {
    const fetchPosts = async () => {
      try {
        if (!isMountedRef.current) return;
        setFeedState(prev => ({ ...prev, isLoading: true, isLoadingMore: false, error: null }));
        const requestId = ++requestIdRef.current;
        const response: TimelineResponse = await withTimeout(
          api.fetchTimeline({ limit: 10 }),
          8000
        );
        if (requestId !== requestIdRef.current) return;
        if (!isMountedRef.current) return;
        const filteredPosts = filterDeletedPosts(getTimelinePosts(response));

        const rawCursor = getTimelineCursor(response);
        let newCursor = '';
        if (rawCursor !== null && rawCursor !== undefined) {
          newCursor = String(rawCursor);
        }

        // hasMore should be based on whether there's a next cursor
        const hasMorePosts = newCursor !== '' && newCursor !== '0' && newCursor !== 'null' && newCursor !== 'undefined';
        setFeedState(prev => ({
          ...prev,
          items: filteredPosts,
          cursor: newCursor !== '' ? newCursor : null,
          hasMore: hasMorePosts,
          isLoading: false
        }));
      } catch (err) {
        console.error('Error fetching posts:', err);
        if (!isMountedRef.current) return;
        setFeedState(prev => ({
          ...prev,
          error: t('post_feed.error_generic'),
          isLoading: false
        }));
      }
    };

    fetchPosts();
  }, [t]);  

  const loadMorePosts = useCallback(async () => {
    if (!isMountedRef.current || loading || loadingMore || !hasMore || !hasUsableTimelineCursor(nextCursor) || isRequestPendingRef.current) return;

    isRequestPendingRef.current = true;
    setPaginationFailed(false);
    setFeedState(prev => ({ ...prev, isLoadingMore: true }));
    const requestId = ++requestIdRef.current;
    try {
      const response: TimelineResponse = await withTimeout(api.fetchTimeline({ limit: 10, cursor: nextCursor }), 8000);
      if (!isMountedRef.current || requestId !== requestIdRef.current) return;

      const incoming = filterDeletedPosts(getTimelinePosts(response));
      const rawCursor = getTimelineCursor(response);
      const cursor = hasUsableTimelineCursor(rawCursor) && String(rawCursor) !== nextCursor ? String(rawCursor) : null;
      setFeedState(prev => {
        const existingIds = new Set(prev.items.map(post => post.id));
        const newPosts = incoming.filter(post => !existingIds.has(post.id));
        return {
          ...prev,
          items: newPosts.length > 0 ? [...prev.items, ...newPosts] : prev.items,
          cursor,
          hasMore: cursor !== null,
          isLoadingMore: false,
        };
      });
    } catch (err) {
      if (!isMountedRef.current || requestId !== requestIdRef.current) return;
      console.error('Error loading more posts:', err);
      setPaginationFailed(true);
      setFeedState(prev => ({ ...prev, isLoadingMore: false }));
    } finally {
      isRequestPendingRef.current = false;
    }
  }, [hasMore, loading, loadingMore, nextCursor, setFeedState]);

  useEffect(() => {
    const sentinel = loadMoreRef.current;
    if (!sentinel || !hasMore || loading || loadingMore || paginationFailed) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) void loadMorePosts();
    }, { root: scrollElement, rootMargin: '0px 0px 900px' });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, loadMorePosts, loading, loadingMore, paginationFailed, scrollElement]);

  const refreshPosts = async () => {
    try {
      const shouldShowSkeleton = posts.length === 0;
      if (shouldShowSkeleton) {
        if (isMountedRef.current) {
          setFeedState(prev => ({ ...prev, isLoading: true }));
        }
      } else {
        if (isMountedRef.current) {
          setIsRefreshing(true);
        }
      }
      if (isMountedRef.current) {
        setFeedState(prev => ({ ...prev, error: null }));
      }
      const requestId = ++requestIdRef.current;
      const response: TimelineResponse = await withTimeout(
        api.fetchTimeline({ limit: 10 }),
        8000
      );
      if (requestId !== requestIdRef.current) return;
      if (!isMountedRef.current) return;
      const filteredPosts = filterDeletedPosts(getTimelinePosts(response));
      setFeedState(prev => {
        if (prev.items.length === 0) {
          return {
            ...prev,
            items: filteredPosts
          };
        }
        const merged = new Map<string, ApiPost>();
        filteredPosts.forEach(post => merged.set(post.id, post));
        prev.items.forEach(post => {
          if (!post.deleted_at && !merged.has(post.id)) merged.set(post.id, post);
        });
        return {
          ...prev,
          items: Array.from(merged.values())
        };
      });

      // Handle next_cursor - can be number, string, or null/undefined
      const rawCursor = getTimelineCursor(response);
      let newCursor = '';
      if (rawCursor !== null && rawCursor !== undefined) {
        newCursor = String(rawCursor);
      }

      // hasMore should be based on whether there's a next cursor
      const hasMorePosts = newCursor !== '' && newCursor !== '0' && newCursor !== 'null' && newCursor !== 'undefined';
      setFeedState(prev => ({
        ...prev,
        cursor: newCursor !== '' ? newCursor : null,
        hasMore: hasMorePosts,
        isLoading: false
      }));
    } catch (err) {
      console.error('Error refreshing posts:', err);
      if (!isMountedRef.current) return;
      setFeedState(prev => ({
        ...prev,
        error: t('post_feed.error_generic'),
        isLoading: false
      }));
    } finally {
      if (isMountedRef.current) {
        setIsRefreshing(false);
      }
    }
  };

  const footerContext = useMemo(() => ({
    theme,
    loadingMore,
    hasMore,
    postsLength: posts.length
  }), [theme, loadingMore, hasMore, posts.length]);

  const showInitialLoading = loading && posts.length === 0;
  const feedRows = useMemo(
    () => injectFlowAds(posts, adsInFlowsEnabled),
    [posts, adsInFlowsEnabled]
  );
  return (
    <div className='w-full relative'>
      {isRefreshing && (
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          className="absolute top-0 left-0 right-0 z-20 pointer-events-none"
        >
          <div className="h-0.5 bg-gradient-to-r from-transparent via-pink-500/80 to-transparent animate-pulse" />
        </motion.div>
      )}
      {/* Posts Feed - Virtualized */}
      <div className='w-full'>
        {showInitialLoading ? (
          <div>
            <div className="space-y-6 px-1">
              {[1, 2, 3, 4, 5].map((index) => (
                <div key={`initial-skeleton-${index}`} className="skyline-feed-card elite-card overflow-hidden">
                  <PostSkeleton theme={theme} />
                </div>
              ))}
            </div>
          </div>
        ) : error ? (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3 }}
            className="flex flex-col items-center justify-center py-12 px-4"
          >
            {/* Error UI content */}
            <div className={`w-full`}>
              <div className="p-4">
                <div className="flex flex-col items-center text-center space-y-4">
                  <div className={`w-16 h-16 sm:w-20 sm:h-20 rounded-2xl sm:rounded-3xl flex items-center justify-center backdrop-blur-xl ${theme === 'dark'
                    ? 'bg-red-500/10 border border-red-500/20'
                    : 'bg-red-50 border border-red-200/50'
                    }`}>
                    <AlertCircle className={`w-8 h-8 sm:w-10 sm:h-10 ${theme === 'dark' ? 'text-red-400' : 'text-red-500'
                      }`} />
                  </div>
                  <div>
                    <h3 className={`text-lg sm:text-xl font-semibold tracking-tight mb-2 ${theme === 'dark' ? 'text-white' : 'text-gray-900'
                      }`}>
                      {t('post_feed.error_title')}
                    </h3>
                    <p className={`text-sm sm:text-base font-medium ${theme === 'dark' ? 'text-white/60' : 'text-gray-500'
                      }`}>
                      {t('post_feed.error_description')}
                    </p>
                  </div>
                  <motion.button
                    onClick={refreshPosts}
                    disabled={loading}
                    className={`flex items-center gap-2.5 px-5 sm:px-6 py-3 sm:py-3.5 rounded-xl sm:rounded-2xl font-semibold text-sm sm:text-base transition-all duration-200 backdrop-blur-xl ${loading
                      ? theme === 'dark'
                        ? 'bg-gray-800/50 text-gray-500 cursor-not-allowed'
                        : 'bg-gray-200/50 text-gray-400 cursor-not-allowed'
                      : theme === 'dark'
                        ? 'bg-white text-black hover:bg-gray-100 active:bg-gray-100'
                        : 'bg-black text-white hover:bg-gray-800 active:bg-gray-800'
                      }`}
                    whileHover={!loading ? { scale: 1.02 } : {}}
                    whileTap={!loading ? { scale: 0.98 } : {}}
                  >
                    <RefreshCw className={`w-4 h-4 sm:w-5 sm:h-5 ${loading ? 'animate-spin' : ''}`} />
                    <span>{loading ? t('post_feed.reloading') : t('post_feed.reload')}</span>
                  </motion.button>
                </div>
              </div>
            </div>
          </motion.div>
        ) : posts.length === 0 ? (
          <AnimatedEmptyState title={t('post_feed.empty')} description={t('starter_question', { ns: 'landing' })}>
            <Link className="cv-btn cv-btn-primary" to="/?compose=post">{t('create_post.title')}</Link>
            <Link className="cv-btn cv-btn-secondary" to="/referrals">{t('referrals.invite_title')}</Link>
          </AnimatedEmptyState>
        ) : (
          <>
            {(!scrollParentRef || scrollElement) && (
              <Virtuoso
                customScrollParent={scrollElement ?? undefined}
                useWindowScroll={!scrollElement}
                data={feedRows}
                computeItemKey={(_, item) => item.id}
                increaseViewportBy={{ top: 400, bottom: 650 }}
                itemContent={(_, item) => item.kind === 'ad' ? (
                  <div style={flowCardRenderStyle} className="cv-item overflow-hidden">
                    <FeatureAdCard theme={theme} placement="flows" />
                  </div>
                ) : (
                  <CoolVibesPostCard post={item.post} onPostClick={onPostClick}
                    onProfileClick={onProfileClick} revealedPhotoKeys={revealedPhotoKeys} />
                )}
              />
            )}
            <div ref={loadMoreRef} className="h-px" aria-hidden="true" />
            {paginationFailed && (
              <div className="flex justify-center py-4">
                <button type="button" className="cv-btn cv-btn-secondary" onClick={() => void loadMorePosts()}>
                  {t('post_feed.reload')}
                </button>
              </div>
            )}
            <FeedFooter context={footerContext} />
          </>
        )}
      </div>
    </div>
  );
};

export default Flows;
