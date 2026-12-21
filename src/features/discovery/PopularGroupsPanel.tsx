import AnimatedEmptyState from '@/components/ui/AnimatedEmptyState';
import React from 'react';
import { useAtomValue } from 'jotai';
import { useNavigate } from '@/router';
import { Users2, RefreshCw } from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext';
import { useAuth } from '../../contexts/AuthContext';
import { useTranslation } from 'react-i18next';
import { api } from '../../services/api';
import { getLocalizedContent } from '../../helpers/helpers';
import { chatStateAtom } from '@/state/chat';
import ChatAvatarImage from '@/features/chat/ChatAvatarImage';
import { buildGroupChatItem, fetchJoinedGroupIds, getPublicGroupImage, type PublicGroupPreview } from '@/features/chat/groupChatItem';

interface PopularGroupsPanelProps {
  showHeader?: boolean;
}

const PAGE_SIZE = 12;
const FIRST_PAGE_TTL = 60_000;
type GroupPage = { groups: PublicGroupPreview[]; cursor: string | null };
let firstPageCache: { page: GroupPage; expiresAt: number } | undefined;
let firstPageRequest: Promise<GroupPage> | undefined;

function getCachedFirstPage() {
  return firstPageCache && firstPageCache.expiresAt > Date.now() ? firstPageCache.page : null;
}

async function requestGroupPage(cursor?: string): Promise<GroupPage> {
  const response = await api.listGroups({ limit: PAGE_SIZE, cursor });
  return {
    groups: Array.isArray(response?.groups) ? response.groups : [],
    cursor: typeof response?.cursor === 'string' && response.cursor && response.cursor !== cursor ? response.cursor : null,
  };
}

function loadFirstPage() {
  const cached = getCachedFirstPage();
  if (cached) return Promise.resolve(cached);
  firstPageRequest ??= requestGroupPage().then(page => {
    firstPageCache = { page, expiresAt: Date.now() + FIRST_PAGE_TTL };
    return page;
  }).finally(() => { firstPageRequest = undefined; });
  return firstPageRequest;
}

export function prefetchPopularGroups() {
  void loadFirstPage().catch(() => { /* The panel can retry when opened. */ });
}

/** Home-tab counterpart to PopularUsersPanel: a grid of public groups to discover/join, reusing the same `chat.group.list` + membership infrastructure as the Messages "Discover groups" strip. */
const PopularGroupsPanel: React.FC<PopularGroupsPanelProps> = ({ showHeader = true }) => {
  const { theme } = useTheme();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation('common');
  const chatState = useAtomValue(chatStateAtom);
  const isDark = theme === 'dark';

  const [page, setPage] = React.useState(getCachedFirstPage);
  const [isLoadingMore, setIsLoadingMore] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [retry, setRetry] = React.useState(0);
  const [memberships, setMemberships] = React.useState<{ userId: string; ids: Set<string> }>();
  const fetchingRef = React.useRef(false);
  const cursor = page?.cursor;
  const hasFirstPage = page !== null;
  const hasGroups = Boolean(page?.groups.length);

  React.useEffect(() => {
    if (hasFirstPage) return;
    let active = true;
    void loadFirstPage().then(result => { if (active) setPage(result); })
      .catch((err: Error) => { if (active) setError(err?.message || 'Fetch error'); });
    return () => { active = false; };
  }, [hasFirstPage, retry]);

  const loadMore = React.useCallback(async () => {
    if (!cursor || fetchingRef.current) return;
    fetchingRef.current = true;
    setIsLoadingMore(true);
    setError(null);
    try {
      const next = await requestGroupPage(cursor);
      setPage(previous => {
        if (!previous || previous.cursor !== cursor) return previous;
        const known = new Set(previous.groups.map(group => group.id));
        return { groups: [...previous.groups, ...next.groups.filter(group => !known.has(group.id))], cursor: next.cursor };
      });
    } catch (err: unknown) {
      setError((err as Error)?.message || 'Fetch error');
    } finally {
      fetchingRef.current = false;
      setIsLoadingMore(false);
    }
  }, [cursor]);

  // Plain (non-virtualized) grid sitting in the page's normal scroll flow —
  // no Virtuoso/customScrollParent here, so a bottom sentinel + IntersectionObserver
  // is the right trigger, not a "Load more" button.
  const sentinelRef = React.useRef<HTMLDivElement | null>(null);
  React.useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !cursor || error || isLoadingMore) return;
    const observer = new IntersectionObserver(entries => {
      if (entries[0]?.isIntersecting) {
        observer.disconnect();
        void loadMore();
      }
    }, { rootMargin: '320px 0px' });
    observer.observe(node);
    return () => observer.disconnect();
  }, [cursor, error, isLoadingMore, loadMore]);
  // Leave the initial request to the directory. The sidebar cache can mark
  // known memberships immediately while the complete inbox loads separately.
  const userId = user?.id == null ? undefined : String(user.id);
  React.useEffect(() => {
    if (!hasGroups || !userId) return;
    let active = true;
    void fetchJoinedGroupIds().then(({ ids }) => { if (active) setMemberships({ userId, ids }); }).catch(() => {});
    return () => { active = false; };
  }, [hasGroups, userId]);

  const isJoined = (id: string) => chatState.chatsList.some(chat => chat.type === 'group' && chat.id === id)
    || (memberships?.userId === userId && memberships?.ids.has(id));

  // Same routing as the Messages Groups directory: a joined group opens its
  // info panel (selecting the cached chat, or rebuilding one from this
  // preview if it's outside the sidebar's capped list); a group the viewer
  // hasn't joined opens the public preview/join route instead.
  const openGroup = (group: PublicGroupPreview) => {
    if (isJoined(group.id)) {
      if (chatState.chatsList.some(chat => chat.id === group.id)) {
        navigate('/messages', { state: { openChat: group.id, openGroupInfo: true } });
      } else {
        navigate('/messages', { state: { groupChat: buildGroupChatItem(group, i18n.language, user?.id), openGroupInfo: true } });
      }
      return;
    }
    if (group.public_username) navigate(`/group/${group.public_username}`);
  };

  const renderError = () => error && (
    <div role="alert" className={`mt-3 rounded-2xl border p-4 ${isDark ? 'border-red-900/40 bg-red-900/10 text-red-200' : 'border-red-100 bg-red-50 text-red-600'}`}>
      <p className="text-sm font-medium">{error}</p>
      <button type="button" onClick={() => {
        if (page) { void loadMore(); return; }
        setError(null);
        setRetry(value => value + 1);
      }} className={`mt-3 inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold transition-colors ${isDark ? 'bg-red-800/60 text-red-100 hover:bg-red-800/80' : 'bg-red-100 text-red-700 hover:bg-red-200'}`}>
        <RefreshCw className="h-4 w-4" />
        {t('app.popular_groups_retry', { defaultValue: 'Try again' })}
      </button>
    </div>
  );

  const renderContent = () => {
    if (!page) {
      if (error) return renderError();
      return (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 sm:gap-4">
          {Array.from({ length: 8 }).map((_, index) => (
            <div
              key={`popular-group-skeleton-${index}`}
              className={`relative overflow-hidden rounded-3xl border ${
                isDark ? 'cv-card-surface-solid border-white/10' : 'border-gray-100 bg-gray-50'
              } aspect-[3/4] animate-pulse`}
            >
              <div className="absolute inset-0">
                <div className={`h-2/3 w-full ${isDark ? 'bg-gray-900' : 'bg-gray-200'}`} />
                <div className={`h-1/3 w-full ${isDark ? 'bg-gray-800' : 'bg-gray-300'}`} />
              </div>
            </div>
          ))}
        </div>
      );
    }

    if (page.groups.length === 0 && !cursor) {
      return <AnimatedEmptyState compact kind="discover" title={t('app.popular_groups_empty', { defaultValue: 'No public groups to show yet.' })} />;
    }

    return (
      <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 sm:gap-4">
        {page.groups.map(group => {
          const title = String(getLocalizedContent(group.title, i18n.language) || '');
          const avatar = getPublicGroupImage(group);
          const joined = isJoined(group.id);
          return (
            <button
              key={group.id}
              type="button"
              onClick={() => openGroup(group)}
              className={`group relative overflow-hidden rounded-3xl border ${
                isDark
                  ? 'cv-card-surface-solid border-white/10 hover:border-[var(--color-brand)]/40'
                  : 'border-gray-100 bg-white hover:border-gray-300'
              } aspect-[3/4] transition-all cursor-pointer`}
            >
              {/* The letter always renders underneath; the image (when it
                  loads) overlays it — ChatAvatarImage renders nothing on a
                  failed protected fetch, so a broken/auth-gated image falls
                  back to the letter instead of showing a broken-image glyph. */}
              <div aria-hidden="true" className={`absolute inset-0 grid place-items-center text-4xl font-bold ${isDark ? 'bg-white/5 text-white/30' : 'bg-gray-100 text-gray-300'}`}>
                {title.charAt(0).toLocaleUpperCase()}
              </div>
              {avatar && (
                <ChatAvatarImage
                  protectedMedia
                  src={avatar}
                  alt=""
                  aria-hidden="true"
                  loading="lazy"
                  decoding="async"
                  className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/40 to-transparent opacity-90" />
              <div className="absolute inset-x-0 bottom-0 flex flex-col gap-1 p-4 text-start">
                <p className="truncate text-base font-bold text-white"><bdi>{title}</bdi></p>
                <p className="text-xs font-semibold text-[var(--color-brand)]/90">
                  {joined
                    ? t('messages.already_joined', { defaultValue: 'Joined' })
                    : t('messages.group_members', { count: group.member_count, defaultValue: '{{count}} members' })}
                </p>
              </div>
            </button>
          );
        })}
      </div>
      {cursor && !error && (
        <div ref={sentinelRef} className="mt-4 flex justify-center py-2" aria-hidden="true">
          {isLoadingMore && <RefreshCw className={`h-5 w-5 animate-spin ${isDark ? 'text-white/40' : 'text-gray-400'}`} />}
        </div>
      )}
      {renderError()}
      </>
    );
  };

  return (
    <section
      className={`rounded-3xl border p-5 sm:p-6 ${isDark ? 'cv-card-surface border-white/10' : 'border-gray-100 bg-white'}`}
    >
      {showHeader && (
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <p className={`text-[0.765rem] font-semibold normal-case tracking-normal ${isDark ? 'text-gray-400' : 'text-gray-500'}`}>
              {t('app.popular_groups_badge', { defaultValue: 'COMMUNITY' })}
            </p>
            <h3 className={`mt-1 text-xl font-bold ${isDark ? 'text-white' : 'text-gray-900'}`}>
              {t('app.popular_groups_title', { defaultValue: 'Discover groups' })}
            </h3>
          </div>
          <div className={`rounded-2xl p-3 ${isDark ? 'bg-white/10 text-white' : 'bg-gray-100 text-gray-700'}`}>
            <Users2 className="h-6 w-6" />
          </div>
        </div>
      )}
      <div>{renderContent()}</div>
    </section>
  );
};

export default PopularGroupsPanel;
