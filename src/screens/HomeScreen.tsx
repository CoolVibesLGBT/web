import ViewTabs from '@/components/ui/ViewTabs';
import { useTranslation } from 'react-i18next';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate, useLocation } from '@/router';
import { useTheme } from '../contexts/ThemeContext';
import Stories from '../features/post/Stories';
import Flows from '../features/post/Flows';
import CreatePost from '../features/post/CreatePost';
import { useSettings } from '../contexts/SettingsContext';
import VibesGL from '../features/post/VibesGL/VibesGL';
import { AnimatePresence, motion } from 'framer-motion';
import { isFeatureEnabled } from '@/config/featureFlags';
import { resolvePublicAssetUrl } from '@/platform/runtime';
import { useSetAtom, useAtom } from 'jotai';
import { flowsStateAtom } from '@/state/flows';
import { storiesStateAtom } from '@/state/stories';
import { api } from '@/services/api';
import type { ApiPost } from '@/features/post/Post';
import {
  filterDeletedPosts,
  getTimelineCursor,
  getTimelinePosts,
  hasUsableTimelineCursor,
  type TimelineResponse,
  withTimeout,
} from '@/features/post/timelineUtils';

import PopularUsersPanel from '../features/discovery/PopularUsersPanel';
import PopularGroupsPanel, { prefetchPopularGroups } from '../features/discovery/PopularGroupsPanel';
import { Users2 } from 'lucide-react';

const LiveTab = React.lazy(() => import('./LiveTab'));

const MAX_HEADER_HEIGHT = 335;
const MIN_HEADER_HEIGHT = 80;

const getRequestedTab = (search: string, liveEnabled: boolean) => {
  const tab = new URLSearchParams(search).get('tab');
  switch (tab) {
    case 'live': return liveEnabled ? 'live' : 'flows';
    case 'cool':
    case 'flows': return 'flows';
    case 'vibes': return 'vibes';
    case 'groups':
    case 'people':
    case 'users': return 'groups';
    default: return null;
  }
};

const getFeedPostKey = (post: ApiPost) => post.id || post.public_id;

const mergeFeedPosts = (...postGroups: Array<Array<ApiPost | undefined>>) => {
  const merged = new Map<string, ApiPost>();
  postGroups.flat().forEach((post) => {
    if (!post || post.deleted_at) return;
    const key = getFeedPostKey(post);
    if (!key || merged.has(key)) return;
    merged.set(key, post);
  });
  return Array.from(merged.values());
};

const HomeScreen: React.FC = () => {
  const { t } = useTranslation('common');
  const { theme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const liveEnabled = isFeatureEnabled('live_enabled');
  const setFeedState = useSetAtom(flowsStateAtom);
  const [storiesState] = useAtom(storiesStateAtom);
  // Hikâye satırı boşken (yüklenmiyor + veri yok) 112px'lik ölü alan
  // ayırtma — bar ile içerik arası boşluk gibi görünüyordu.
  const reserveStoriesSpace = storiesState.isLoading || storiesState.items.length > 0;
  const [activeTab, setActiveTab] = useState(() => getRequestedTab(location.search, liveEnabled) ?? 'flows');
  const [isCreatePostOpen, setIsCreatePostOpen] = useState(false);
  const { setShowBottomBar } = useSettings();

  useEffect(() => {
    const tab = getRequestedTab(location.search, liveEnabled);
    if (tab) setActiveTab(tab);
  }, [location.search, liveEnabled]);

  useEffect(() => {
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(prefetchPopularGroups, { timeout: 1000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(prefetchPopularGroups, 300);
    return () => window.clearTimeout(id);
  }, []);

  useEffect(() => {
    setShowBottomBar(activeTab === 'flows' || activeTab === 'groups');
  }, [activeTab, setShowBottomBar]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleCreatePost = () => {
      setActiveTab('flows');
      setShowBottomBar(true);
      setIsCreatePostOpen(true);
    };

    window.addEventListener('cv:create-post', handleCreatePost);
    return () => window.removeEventListener('cv:create-post', handleCreatePost);
  }, [setShowBottomBar]);

  // Handle post click - update URL
  const handlePostClick = useCallback((postId: string, username: string) => {
    navigate(`/${username}/status/${postId}`, { replace: true });
  }, [navigate]);

  // Handle profile click - navigate to profile page
  const handleProfileClick = useCallback((username: string) => {
    navigate(`/${username}`, { replace: true });
  }, [navigate]);

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const storiesShellRef = useRef<HTMLDivElement>(null);
  const lastScrollTopRef = useRef(0);
  const isTickingRef = useRef(false);

  const updateHeaderVisibility = useCallback(() => {
    const scrollTop = lastScrollTopRef.current;
    const nextHeight = Math.max(MIN_HEADER_HEIGHT, MAX_HEADER_HEIGHT - scrollTop);
    const progress = Math.max(
      0,
      Math.min(
        1,
        (nextHeight - MIN_HEADER_HEIGHT) / (MAX_HEADER_HEIGHT - MIN_HEADER_HEIGHT)
      )
    );
    const storiesShell = storiesShellRef.current;
    if (storiesShell) {
      storiesShell.style.opacity = progress.toFixed(3);
      // Bar hikâye bloğunu ortadan kesmesin diye en ufak kaydırmada kapat:
      // eşik yüksekte, yükseklik de kapanır, akış boşluğu yutar.
      storiesShell.style.maxHeight = progress < 0.85 ? '0px' : '640px';
      storiesShell.style.pointerEvents = progress < 0.85 ? 'none' : 'auto';
    }
    isTickingRef.current = false;
  }, []);

  const handleScroll = useCallback(() => {
    if (!scrollContainerRef.current) return;
    lastScrollTopRef.current = scrollContainerRef.current.scrollTop;

    if (!isTickingRef.current) {
      isTickingRef.current = true;
      requestAnimationFrame(updateHeaderVisibility);
    }
  }, [updateHeaderVisibility]);

  useEffect(() => {
    const current = scrollContainerRef.current;
    if (current) {
      current.addEventListener('scroll', handleScroll, { passive: true });
    }
    return () => {
      if (current) {
        current.removeEventListener('scroll', handleScroll);
      }
    };
  }, [handleScroll]);

  const refreshFeedAfterPostCreated = useCallback(async (createdPost?: ApiPost) => {
    setActiveTab('flows');
    setShowBottomBar(true);
    setIsCreatePostOpen(false);

    if (createdPost && !createdPost.deleted_at) {
      setFeedState(prev => ({
        ...prev,
        items: mergeFeedPosts([createdPost], prev.items),
        isLoading: false,
        error: null,
      }));
    }

    requestAnimationFrame(() => {
      scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    });

    try {
      const response = await withTimeout(
        api.fetchTimeline({ limit: 10 }) as Promise<TimelineResponse>,
        8000
      );
      const freshPosts = filterDeletedPosts(getTimelinePosts(response));
      const rawCursor = getTimelineCursor(response);
      const cursor = rawCursor !== null && rawCursor !== undefined ? String(rawCursor) : null;

      setFeedState(prev => ({
        ...prev,
        items: mergeFeedPosts(freshPosts, createdPost ? [createdPost] : [], prev.items),
        cursor,
        hasMore: hasUsableTimelineCursor(rawCursor),
        isLoading: false,
        isLoadingMore: false,
        error: null,
      }));
    } catch (error) {
      console.error('Error refreshing feed after post creation:', error);
      setFeedState(prev => ({
        ...prev,
        isLoading: false,
        isLoadingMore: false,
        error: prev.items.length > 0 ? null : prev.error,
      }));
    }
  }, [setFeedState, setShowBottomBar]);


  return (
    <div
      ref={scrollContainerRef}
      style={{
        height: '100%',
        overflowY: 'auto',
        WebkitOverflowScrolling: 'touch',
      }}
      className="flex h-full flex-col overflow-y-auto no-scrollbar">

      {(
        <div className="cv-tab-bar cv-tab-bar--top bg-[var(--cv-card-bg-solid)]">
          <ViewTabs items={[
 ...(liveEnabled ? [{ id: 'live' as const, label: 'Live', icon: <img src={resolvePublicAssetUrl('/icons/live.webp')} alt="" /> }] : []),
 { id: 'flows' as const, label: 'Cool', icon: <img src={resolvePublicAssetUrl('/icons/flows.webp')} alt="" /> },
 { id: 'groups' as const, label: t('app.groups'), icon: <Users2 /> },
 { id: 'vibes' as const, label: 'Vibes', icon: <img src={resolvePublicAssetUrl('/icons/vibes.webp')} alt="" /> },
]} activeId={activeTab} onSelect={id => { setActiveTab(id); setShowBottomBar(id === 'flows' || id === 'groups'); }} label={t('app.nav.home')} />
        </div>
      )}

      {
        activeTab === "flows" && (
          <div
            ref={storiesShellRef}
            className="flex-shrink-0 px-1 pb-4 transition-[opacity,max-height] duration-200 ease-out flex flex-col gap-4 overflow-hidden"
            style={{
              opacity: 1,
              pointerEvents: 'auto',
              maxHeight: 640,
            }}>
            <div style={{ minHeight: reserveStoriesSpace ? 112 : 0 }}>
              <Stories />
            </div>
            <div className="w-full">
              <PopularUsersPanel limit={15} variant="horizontal" showHeader={true} />
            </div>
          </div>
        )
      }

      <main className="min-h-0 flex-grow w-full min-w-0 pb-4">
        {/* Posts Feed or Vibes Grid or People Grid */}
        <AnimatePresence mode="wait">
          {activeTab === 'flows' ? (
            <Flows
              key="flows"
              onPostClick={handlePostClick}
              onProfileClick={handleProfileClick}
              scrollParentRef={scrollContainerRef}
            />
          ) : activeTab === 'groups' ? (
            <div key="groups" className="w-full max-w-[640px] mx-auto px-4 py-2">
              <PopularGroupsPanel />
            </div>
          ) : activeTab === 'live' && liveEnabled ? (
            <React.Suspense fallback={null}>
              <LiveTab key="live" theme={theme} />
            </React.Suspense>
          ) : (
            <VibesGL key="vibes" />
          )}
        </AnimatePresence>
      </main>

      {/* CreatePost Modal */}
      <AnimatePresence>
        {isCreatePostOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="cv-modal-glass-backdrop fixed inset-0 z-[900] flex items-start justify-center overflow-y-auto p-3 md:items-center md:p-6"
            onClick={() => setIsCreatePostOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 18 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 18 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className={`cv-modal-glass-panel mt-16 flex max-h-[calc(100vh-6rem)] w-full max-w-2xl flex-col overflow-y-auto rounded-[20px] border no-scrollbar md:mt-0 ${theme === 'dark'
                ? 'text-white'
                : 'text-slate-950'
                }`}
              onClick={(event) => event.stopPropagation()}
            >
              <CreatePost
                title="Create Post"
                buttonText="Post"
                fullScreen={false}
                allowFullScreenToggle={false}
                placeholder="Every vibe tells a story. What's yours? 🌈"
                canClose={true}
                onClose={() => setIsCreatePostOpen(false)}
                onPostCreated={refreshFeedAfterPostCreated}
              />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default HomeScreen;
