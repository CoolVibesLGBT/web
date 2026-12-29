import { isAxiosError } from 'axios';
import { incomingPhotoChange, photoRequestsRoute } from '@/features/notifications/photoRequests';
import AnimatedEmptyState from '@/components/ui/AnimatedEmptyState';
import ViewTabs from '@/components/ui/ViewTabs';
import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { useTheme } from '../contexts/ThemeContext';
import { useNavigate } from '@/router';
import { Virtuoso } from 'react-virtuoso';
import {
  Bell,
  Lock,
  UserPlus,
  UserMinus,
  Heart,
  MessageCircle,
  Settings,
  CheckCheck,
  Gift,
  Sparkles,
  Eye,
  Users,
  AlertCircle,
} from 'lucide-react';
import { api } from '../services/api';
import { useSocket } from '../contexts/SocketContext';
import { getLanguageTag } from '@/i18n/language';
import { useAuth } from '../contexts/AuthContext';
import NotificationItem, { type Notification } from '../features/notifications/NotificationItem';
import { useTranslation } from 'react-i18next';

const NotificationsScreen: React.FC = () => {
  const { user, isAuthenticated } = useAuth();
  return isAuthenticated ? <Inbox key={user?.public_id ?? user?.id} /> : null;
};

const Inbox = () => {
  const { theme } = useTheme();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation('common');
  const [activeTab, setActiveTab] = useState<'all' | 'messages' | 'matches' | 'likes' | 'follows' | 'gifts' | 'other'>('all');
  const { socket } = useSocket();
  const { user } = useAuth();
  const accountId = user?.public_id ?? user?.id;
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [scrollParent, setScrollParent] = useState<HTMLDivElement | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [failedRead, setFailedRead] = useState<{ id?: string; unsupported: boolean } | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const fetching = useRef(false);
  const generation = useRef(0);
  const pendingReads = useRef(new Set<string>());

  const getNotificationIcon = (type: string) => {
    switch (type) {
      case 'chat_message': return MessageCircle;
      case 'new_match': return Heart;
      case 'profile_visit': return Eye;
      case 'friend_request': return UserPlus;
      case 'private_photo_access_request':
      case 'private_photo_access_response': return Lock;
      case 'event_reminder': return Bell;
      case 'system_alert': return AlertCircle;
      case 'like': return Heart;
      case 'gift': return Gift;
      case 'follow': return UserPlus;
      case 'unfollow': return UserMinus;
      case 'super_like': return Sparkles;
      case 'message_read': return CheckCheck;
      case 'match_unmatch': return Users;
      case 'referral': return Users;
      default: return Bell;
    }
  };

  const messageCount = notifications.filter(n => ['chat_message', 'message_read', 'chat_group_added'].includes(n.type)).length;
  const matchCount = notifications.filter(n => n.type === 'new_match' || n.type === 'match_unmatch').length;
  const likeCount = notifications.filter(n => n.type === 'like' || n.type === 'super_like').length;
  const followCount = notifications.filter(n => n.type === 'follow' || n.type === 'unfollow').length;
  const giftCount = notifications.filter(n => ['gift', 'broadcast_gift'].includes(n.type)).length;
  const unreadCount = notifications.filter(n => !n.is_read).length;
  const otherCount = notifications.length - messageCount - matchCount - likeCount - followCount - giftCount;

  const notificationTabs = useMemo(() => ([
    { id: 'all', label: t('notifications.all'), count: notifications.length, icon: Bell },
    { id: 'messages', label: t('notifications.messages'), count: messageCount, icon: MessageCircle },
    { id: 'matches', label: t('notifications.matches'), count: matchCount, icon: Heart },
    { id: 'likes', label: t('notifications.likes'), count: likeCount, icon: Sparkles },
    { id: 'follows', label: t('notifications.follows'), count: followCount, icon: UserPlus },
    { id: 'gifts', label: t('notifications.gifts'), count: giftCount, icon: Gift },
    { id: 'other', label: t('notifications.other'), count: otherCount, icon: Bell },
  ]), [followCount, giftCount, likeCount, matchCount, messageCount, notifications.length, otherCount, t]);

  const filteredNotifications = activeTab === 'all'
    ? notifications
    : activeTab === 'messages'
      ? notifications.filter(n => ['chat_message', 'message_read', 'chat_group_added'].includes(n.type))
      : activeTab === 'matches'
        ? notifications.filter(n => n.type === 'new_match' || n.type === 'match_unmatch')
        : activeTab === 'likes'
          ? notifications.filter(n => n.type === 'like' || n.type === 'super_like')
          : activeTab === 'follows'
            ? notifications.filter(n => n.type === 'follow' || n.type === 'unfollow')
            : activeTab === 'gifts'
              ? notifications.filter(n => ['gift', 'broadcast_gift'].includes(n.type))
              : notifications.filter(n =>
                !['chat_message', 'message_read', 'chat_group_added', 'new_match', 'match_unmatch', 'like', 'super_like', 'follow', 'unfollow', 'gift', 'broadcast_gift'].includes(n.type)
              );

  const locale = getLanguageTag(i18n.language);
  const relative = useMemo(() => new Intl.RelativeTimeFormat(locale, { numeric: 'auto', style: 'short' }), [locale]);
  const formatTime = (createdAt: string) => {
    const created = new Date(createdAt);
    if (!Number.isFinite(created.getTime())) return '';
    const minutes = Math.max(0, Math.floor((Date.now() - created.getTime()) / 60000));
    if (!minutes) return relative.format(0, 'second');
    if (minutes < 60) return relative.format(-minutes, 'minute');
    if (minutes < 1440) return relative.format(-Math.floor(minutes / 60), 'hour');
    if (minutes < 10080) return relative.format(-Math.floor(minutes / 1440), 'day');
    return created.toLocaleDateString(locale);
  };

  const fetchNotifications = useCallback(async (cursor: string | null = null) => {
    if (cursor && fetching.current) return;
    const request = ++generation.current;
    fetching.current = true;
    setLoading(true);
    setLoadFailed(false);
    try {
      const res = await api.checkNewNotifications(30, cursor);
      if (request !== generation.current) return;
      if (!Array.isArray(res?.notifications)) throw new Error('Missing inbox');
      const nextCursor = res.cursor?.next ?? res.next_cursor ?? null;
      setNext(nextCursor && nextCursor !== cursor ? nextCursor : null);
      setNotifications(previous => {
        const known = new Map(previous.map(item => [item.id, item]));
        const merged = cursor ? known : new Map<string, Notification>();
        for (const item of res.notifications) {
          if (!item.id) continue;
          const read = known.get(item.id)?.is_read || item.is_read;
          merged.set(item.id, read === item.is_read ? item : { ...item, is_read: read });
        }
        return [...merged.values()];
      });
    } catch {
      if (request === generation.current) setLoadFailed(true);
    } finally {
      if (request === generation.current) {
        fetching.current = false;
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void fetchNotifications();
    return () => { generation.current++; };
  }, [fetchNotifications]);

  useEffect(() => {
    if (!socket) return;
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void fetchNotifications(), 250);
    };
    const photoChange = (raw: unknown) => {
      if (incomingPhotoChange(raw, accountId)) refresh();
    };
    socket.on('private_photo_changed', photoChange);
    socket.on('notification', refresh);
    socket.on('connect', refresh);
    return () => {
      clearTimeout(timer);
      socket.off('private_photo_changed', photoChange);
      socket.off('notification', refresh);
      socket.off('connect', refresh);
    };
  }, [socket, fetchNotifications, accountId]);

  const markRead = useCallback(async (id?: string) => {
    const pending = pendingReads.current;
    if (pending.has('*') || (id && pending.has(id))) return;
    pending.add(id ?? '*');
    if (!id) setMarkingAll(true);
    setFailedRead(null);
    try {
      await api.markNotificationsRead(id ? { notification_id: id } : { all: true });
      if (id) {
        setNotifications(previous => previous.map(item => item.id === id ? { ...item, is_read: true } : item));
      } else {
        // A concurrent incoming notification may still be unread.
        await fetchNotifications();
      }
    } catch (error) {
      const unsupported = isAxiosError(error) && error.response?.status === 400 &&
        error.response.data === 'Unknown action';
      setFailedRead({ id, unsupported });
    } finally {
      pending.delete(id ?? '*');
      if (!id) setMarkingAll(false);
    }
  }, [fetchNotifications]);

  const handleNotificationClick = (notification: Notification) => {
    if (!notification.is_read) void markRead(notification.id);
    const target = notification.payload?.data;
    if (notification.type === 'private_photo_access_request') {
      navigate(photoRequestsRoute);
    } else if (['chat_message', 'message_read', 'chat_group_added'].includes(notification.type)) {
      navigate('/messages', { state: { openChat: target?.chat_id } });
    } else if (target?.post_id) {
      navigate(`/status/${encodeURIComponent(String(target.post_id))}`);
    } else if (notification.type === 'new_match' || notification.type === 'match_unmatch') navigate('/match?tab=matches');
    else if (notification.type === 'referral') navigate('/referrals');
    else if (notification.sender?.username) navigate(`/${encodeURIComponent(notification.sender.username)}`);
  };

  const divider = <div className="h-px w-full bg-[var(--cv-inner-border)]" />;
  const hasCategoryCopy = i18n.exists(`common:notifications.no_${activeTab}`, { fallbackLng: false });
  const emptyTitle = hasCategoryCopy ? t(`notifications.no_${activeTab}`) : t('notifications.no_notifications');
  const emptyMessage = hasCategoryCopy ? t(`notifications.empty_message_${activeTab}`) : t('notifications.empty_message_all');

  return (
    <div ref={setScrollParent} className="skyline-page-scroll w-full bg-[var(--cv-page-bg)] text-[var(--cv-neutral-1)]">
      <div className="cv-page-toolbar">
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => void markRead()}
            disabled={markingAll || loading || (unreadCount === 0 && !next)}
            aria-label={t('notifications.mark_all_read')}
            className="flex min-h-11 items-center gap-1.5 rounded-[16px] bg-[var(--cv-neutral-1)] px-3.5 text-[0.765rem] font-semibold text-[var(--cv-page-bg)] transition-all hover:bg-[var(--cv-neutral-1-hover)] active:scale-[0.98] disabled:cursor-default disabled:opacity-40"
          >
            <CheckCheck className="h-4 w-4 shrink-0" />
            <span className="hidden sm:inline">{t('notifications.mark_all_read')}</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/settings')}
            aria-label={t('notifications.settings')}
            title={t('notifications.settings')}
            className="flex h-11 w-11 items-center justify-center rounded-[16px] bg-[var(--cv-surface-3)] text-[var(--cv-neutral-1)] transition-all hover:bg-[var(--cv-surface-3-hover)]"
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
      </div>
      <div className="mx-auto flex min-h-full w-full max-w-2xl flex-col gap-5 px-4 pb-10 pt-4 md:px-6">
        {/* Summary */}
        <section className="overflow-hidden rounded-[12px] bg-[var(--cv-card-bg-solid)]">
          <div className="flex items-center justify-between gap-4 p-4">
            <p className="text-[0.882rem] font-medium leading-tight">{t('notifications.all')}</p>
            <p className="text-[1.0rem] font-bold leading-none">{notifications.length}</p>
          </div>
          {divider}
          <div className="flex items-center justify-between gap-4 p-4">
            <p className="text-[0.882rem] font-medium leading-tight">{t('notifications.unread')}</p>
            <p className={`text-[1.0rem] font-bold leading-none ${unreadCount > 0 ? 'text-[var(--color-brand)]' : ''}`}>{unreadCount}</p>
          </div>
        </section>

        {/* Filter chips */}
        <ViewTabs items={notificationTabs.map(({ icon: Icon, ...item }) => ({ ...item, icon: <Icon /> }))} activeId={activeTab} onSelect={id => setActiveTab(id as typeof activeTab)} label={t('notifications.title')} />

        <main className="min-h-0" aria-busy={loading || markingAll}>
          {(loadFailed || failedRead) && (
            <div role="alert" className="flex items-center justify-between gap-3">
              {t(failedRead?.unsupported ? 'notifications.read_unavailable' : 'chat_actions.action_failed')}
              <button type="button" className="min-h-11 px-3 font-semibold"
                onClick={() => {
                  if (failedRead) void markRead(failedRead.id);
                  else void fetchNotifications(next);
                }}>
                {t('nearby.try_again')}
              </button>
            </div>
          )}
          {filteredNotifications.length === 0 && !loading && !loadFailed && !next &&
            <AnimatedEmptyState title={emptyTitle} description={emptyMessage} />}
          {scrollParent && filteredNotifications.length > 0 && (
            <Virtuoso
              key={activeTab}
              className="overflow-hidden rounded-[12px] bg-[var(--cv-card-bg-solid)]"
              customScrollParent={scrollParent}
              data={filteredNotifications}
              computeItemKey={(_, item) => item.id}
              endReached={() => {
                if (next && !loading && !loadFailed) void fetchNotifications(next);
              }}
              itemContent={(index, notification) => (
                <>
                  <NotificationItem
                    notification={notification}
                    onClick={() => handleNotificationClick(notification)}
                    theme={theme}
                    getNotificationIcon={getNotificationIcon}
                    formatTime={formatTime}
                    index={index}
                  />
                  {index < filteredNotifications.length - 1 && divider}
                </>
              )}
            />
          )}
          {loading && <p role="status" className="p-4 text-center">{t('loading')}</p>}
          {next && !loading && !loadFailed && (
            <button type="button" className="min-h-11 w-full px-3 font-semibold"
              onClick={() => void fetchNotifications(next)}>{t('nearby.load_more')}</button>
          )}
        </main>
      </div>
    </div>
  );
};

export default NotificationsScreen;
