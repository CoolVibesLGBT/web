import AvatarImage from '@/components/ui/AvatarImage'
import React, { useState, Suspense } from 'react';
import ChunkErrorBoundary from './components/ui/ChunkErrorBoundary';
import { armHomeHistoryGuard, useLocation, useNavigate } from '@/router';
import { motion, AnimatePresence } from 'framer-motion';
import { lazyView } from '@/router/lazyView';
import { currentCredential } from '@/services/browserSession';

// Lazy load screens for performance optimization
const MatchScreen = lazyView(() => import('./screens/MatchScreen'));
const NearbyScreen = lazyView(() => import('./screens/NearbyScreen'));
const LiveScreen = lazyView(() => import('./screens/LiveScreen'));
const ProfileScreen = lazyView(() => import('./screens/ProfileScreen'));
const AppearanceScreen = lazyView(() => import('./screens/AppearanceScreen'));
const ChatBackgroundScreen = lazyView(async () => ({
  default: (await import('./screens/AppearanceScreen')).ChatBackgroundScreen,
}));
const ProfileEngagementsScreen = lazyView(() => import('./screens/ProfileEngagementsScreen'));
const SearchScreen = lazyView(() => import('./screens/SearchScreen'));
const MessagesScreen = lazyView(() => import('./screens/MessagesScreen'));
const GroupsBrowseScreen = lazyView(() => import('./screens/GroupsBrowseScreen'));
const GroupInviteScreen = lazyView(() => import('./screens/GroupInviteScreen'));
const NotificationsScreen = lazyView(() => import('./screens/NotificationsScreen'));
const PlaceDetailsScreen = lazyView(() => import('./screens/PlaceDetailsScreen'));
const HomeScreen = lazyView(() => import('./screens/HomeScreen'));
const ClassifiedsScreen = lazyView(() => import('./screens/ClassifiedsScreen'));
const ClassifiedDetailScreen = lazyView(() => import('./screens/ClassifiedDetailScreen'));
const SettingsScreen = lazyView(() => import('./screens/SettingsScreen'));
const LandingPage = lazyView(() => import('./screens/LandingPage'));
const PremiumScreen = lazyView(() => import('./screens/PremiumScreen'));
const PostDetails = lazyView(() => import('./screens/PostDetails'));
const WalletScreen = lazyView(() => import('./screens/WalletScreen'));
const PlacesScreen = lazyView(() => import('./screens/PlacesScreen'));
const ReferralsScreen = lazyView(() => import('./screens/ReferralsScreen'));
const ReferralHandler = lazyView(() => import('./screens/ReferralHandler'));
const CheckInScreen = lazyView(() => import('./screens/CheckInScreen'));
const BrandkitScreen = lazyView(() => import('./screens/BrandkitScreen'));
const LegalScreen = lazyView(() => import('./screens/LegalScreen'));

import SplashScreen from './components/ui/SplashScreen';
import RouteLoader from './components/ui/RouteLoader';
import AnimatedEmptyState from '@/components/ui/AnimatedEmptyState';
import { useTheme } from './contexts/ThemeContext';
import { useAuth } from './contexts/AuthContext';
import PhotoRequestNotice from '@/features/notifications/PhotoRequestNotice';
import { useSettings } from './contexts/SettingsContext';
import AuthWizard from './features/auth/AuthWizard';
import { MapPin, MessageCircle, User, Sun, Moon, MoreHorizontal, LogOut, Settings as SettingsIcon, Globe, Home, Plus, Menu, ArrowLeft } from 'lucide-react';
import { AppHeader, AppTabBar, GroupedSection, ListRow, Sheet } from '@/components/ui/Interface';
import LanguageSelector from './components/ui/LanguageSelector';
import { applyPreferredLanguage } from './i18n';
import IllustratedIcon from '@/components/ui/IllustratedIcon';
import '@/features/illustrations/IllustratedNavigation.css';
import { getLanguageTag, normalizeLanguage } from '@/i18n/language';
import { useSEO } from '@/hooks/useSEO';
import { legalPath } from '@/features/legal/publicRoutes';
import { cityFor, publicRoute } from '@/seo/publicLocales';
import { getRouteSeo } from '@/seo/routeSeo';
import { useTranslation } from 'react-i18next';
import { DEFAULT_APP_NAME } from './constants/constants';
import TrendsPanel, { type NormalizedTrend } from './features/discovery/TrendsPanel';
import PwaInstallPrompt, { PwaInstallProvider, usePwaInstall } from './components/ui/PwaInstallPrompt';
import ConfirmationModal from './components/ui/ConfirmationModal';
import { isFeatureEnabled } from '@/config/featureFlags';
const ACTIVE_SCREEN_BY_PATH: Record<string, string> = {
  '/': 'pride',
  '/pride': 'pride',
  '/home': 'pride',
  '/live': 'live',
  '/search': 'search',
  '/nearby': 'nearby',
  '/match': 'match',
  '/messages': 'messages',
  '/notifications': 'notifications',
  '/places': 'places',
  '/wallet': 'wallet',
  '/referrals': 'referrals',
  '/classifieds': 'classifieds',
  '/checkin': 'checkin',
  '/settings': 'settings',
  '/profile': 'profile',
};

const RESERVED_SINGLE_SEGMENT_ROUTES = new Set([
  'classifieds',
  'checkin',
  'home',
  'landing',
  'brandkit',
  'live',
  'match',
  'messages',
  'nearby',
  'notifications',
  'places',
  'premium',
  'pride',
  'profile',
  'referrals',
  'search',
  'settings',
  'splash',
  'wallet',
]);

const RIGHT_SIDEBAR_HIDDEN_PATHS = ['/messages', '/landing', '/premium'];

// Match the xl breakpoint so a hidden desktop panel never fetches trends.
const desktopQuery = typeof window === 'undefined' ? null : window.matchMedia('(min-width: 80rem)');
const isDesktop = () => desktopQuery?.matches ?? false;
function subscribeDesktop(notify: () => void) {
  desktopQuery?.addEventListener('change', notify);
  return () => desktopQuery?.removeEventListener('change', notify);
}

// Keep the guard and the screen lookup on the same set of destinations.
const memberScreens = new Map([
  ['/checkin', CheckInScreen],
  ['/classifieds', ClassifiedsScreen],
  ['/home', HomeScreen],
  ['/live', LiveScreen],
  ['/match', MatchScreen],
  ['/messages', MessagesScreen],
  ['/nearby', NearbyScreen],
  ['/notifications', NotificationsScreen],
  ['/premium', PremiumScreen],
  ['/pride', HomeScreen],
  ['/profile', ProfileScreen],
  ['/referrals', ReferralsScreen],
  ['/search', SearchScreen],
  ['/settings', SettingsScreen],
  ['/wallet', WalletScreen],
]);

const isProtectedRoutePath = (path: string) =>
  memberScreens.has(path) || /^\/(checkin|classifieds)\/[^/]+$/.test(path);

function activeDestination(path: string, search: string, live: boolean) {
  if (path === '/' && live && new URLSearchParams(search).get('tab') === 'live') return 'live';
  if (path === '/live' && !live) return 'pride';
  if (path.startsWith('/classifieds/')) return 'classifieds';
  if (path.startsWith('/checkin/')) return 'checkin';
  if (path.startsWith('/places/')) return 'places';
  if (path.startsWith('/settings/')) return 'settings';
  if (path.startsWith('/messages/') || path.startsWith('/group/') || path === '/discover/groups') return 'messages';
  return ACTIVE_SCREEN_BY_PATH[path] ?? (/^\/[^/]+$/.test(path) ? 'profile' : null);
}

const normalizePath = (path: string) => {
  if (!path) return '/';
  if (path !== '/' && path.endsWith('/')) {
    return path.slice(0, -1);
  }
  return path;
};

// Only request code for the current URL while translations and session load.
// The route guard below still decides whether a screen may mount or fetch data.
function preloadEntry() {
  const pathname = normalizePath(window.location.pathname);
  const path = publicRoute(pathname)?.base ?? pathname;
  const signedInHint = Boolean(currentCredential().token);
  if (pathname === '/landing' || path === '/') {
    return (pathname === '/landing' || !signedInHint ? LandingPage : HomeScreen).preload();
  }
  if (path === '/places' || cityFor(path)) return PlacesScreen.preload();
  if (legalPath(path)) return LegalScreen.preload();
  if (signedInHint && (path !== '/live' || isFeatureEnabled('live_enabled'))) {
    return memberScreens.get(path)?.preload();
  }
}

if (typeof window !== 'undefined') void preloadEntry();

function AppContent() {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isAuthWizardOpen, setIsAuthWizardOpen] = useState(false);
  const [isLanguageSelectorOpen, setIsLanguageSelectorOpen] = useState(false);
  const [isRailProfileMenuOpen, setIsRailProfileMenuOpen] = useState(false);
  const [showInstallBanner, setShowInstallBanner] = useState(false);
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);

  const rtlLangs = React.useMemo(() => new Set(['ar', 'he', 'fa', 'ur']), []);

  const { theme, toggleTheme } = useTheme();
  const { user, isAuthenticated, isAuthReady, restoreFailed, retryAuthentication, logout } = useAuth();
  const { showBottomBar } = useSettings();
  const address = useLocation();
  const regional = publicRoute(address.pathname);
  const location = regional && regional.locale.lang !== 'en' ? { ...address, pathname: regional.base } : address;
  const navigate = useNavigate();
  const { t, i18n } = useTranslation('common');
  const { canInstall } = usePwaInstall();
  const previousCanInstallRef = React.useRef(false);
  const showSidebarInstallCard = canInstall && !showInstallBanner;
  const liveEnabled = isFeatureEnabled('live_enabled');
  const handleBannerDismiss = React.useCallback(() => {
    setShowInstallBanner(false);
  }, []);
  const languageDisplay = React.useMemo(() => {
    const lang = i18n?.language || 'en';
    const base = lang.split('-')[0] || lang;
    return base.toUpperCase();
  }, [i18n?.language]);
  const profilePath = React.useMemo(() => `/${user?.username || 'profile'}`, [user?.username]);
  const displayName = user?.displayname || user?.username || 'User';
  const username = user?.username || 'username';
  const shouldShowRightSidebar = !RIGHT_SIDEBAR_HIDDEN_PATHS.some(p => location.pathname === p || location.pathname.startsWith(p + '/'));

  // Nearby and Check-In publish their full-screen map state to the shell.
  const [isNearbyImmersiveView, setIsNearbyImmersiveView] = React.useState(false);
  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleNearbyControlsState = (event: Event) => {
      const detail = (event as CustomEvent<{ viewMode?: string } | null>).detail;
      const mode = detail?.viewMode;
      setIsNearbyImmersiveView(mode === 'map');
    };
    window.addEventListener('cv:nearby-controls-state', handleNearbyControlsState);
    return () => window.removeEventListener('cv:nearby-controls-state', handleNearbyControlsState);
  }, []);
  const [isCheckInImmersiveView, setIsCheckInImmersiveView] = React.useState(false);
  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleCheckInControlsState = (event: Event) => {
      const detail = (event as CustomEvent<{ viewMode?: string } | null>).detail;
      setIsCheckInImmersiveView(detail?.viewMode === 'map');
    };
    window.addEventListener('cv:checkin-controls-state', handleCheckInControlsState);
    return () => window.removeEventListener('cv:checkin-controls-state', handleCheckInControlsState);
  }, []);

  const routeSeoPath = React.useMemo(
    () => (!liveEnabled && location.pathname === '/live' ? '/' : location.pathname),
    [liveEnabled, location.pathname]
  );
  const routeSeo = React.useMemo(() => {
    const seo = getRouteSeo(routeSeoPath);
    if (routeSeoPath === '/landing' || (routeSeoPath === '/' && !isAuthenticated)) {
      return { ...seo, title: t('seo_title', { ns: 'landing' }), description: t('seo_description', { ns: 'landing' }), canonical: '/' };
    }
    if (routeSeoPath === '/brandkit') return { ...seo, title: t('brandkit.title', { ns: 'landing' }), description: t('brandkit.description', { ns: 'landing' }) };
    return seo;
  }, [isAuthenticated, routeSeoPath, t]);
  const normalizedPath = React.useMemo(
    () => normalizePath(location.pathname || '/'),
    [location.pathname]
  );
  const legalRoute = legalPath(normalizedPath);
  // The localized legal screen owns its canonical and metadata on every navigation.
  useSEO(routeSeo, !legalRoute && (!regional || (isAuthenticated && location.pathname === '/'))
    && !location.pathname.startsWith('/group/') && !location.pathname.startsWith('/invite/') && location.pathname !== '/messages/groups');
  const isHomePerformanceRoute = normalizedPath === '/' || normalizedPath === '/home' || normalizedPath === '/pride';

  React.useEffect(() => {
    if (isAuthReady && isAuthenticated && isHomePerformanceRoute) {
      armHomeHistoryGuard();
    }
  }, [isAuthReady, isAuthenticated, isHomePerformanceRoute]);

  React.useEffect(() => {
    if (!isAuthReady || isAuthenticated || !isProtectedRoutePath(normalizedPath)) {
      return;
    }
    navigate('/', { replace: true });
  }, [isAuthReady, isAuthenticated, navigate, normalizedPath]);

  // Discovery results include the signed-in viewer's private reactions.
  const viewerId = user?.public_id ?? user?.id;
  const routeElement = React.useMemo(() => {
    const path = normalizedPath;

    if (!isAuthReady && path !== '/landing' && !legalRoute && path !== '/brandkit' && path !== '/splash') {
      if (!restoreFailed) return <RouteLoader />;
      return (
        <div className="flex min-h-dvh items-center justify-center p-4" role="alert">
          <AnimatedEmptyState title={t('app.screen_error_title')} description={t('post_feed.error_description')}>
            <button type="button" className="cv-btn cv-btn-primary min-h-11" onClick={retryAuthentication}>{t('nearby.try_again')}</button>
            <button type="button" className="cv-btn cv-btn-secondary min-h-11" onClick={logout}>{t('app.logout')}</button>
          </AnimatedEmptyState>
        </div>
      );
    }

    // A signed-out direct visit is already redirecting to the landing page.
    // Never mount protected content or a second sign-in screen in between.
    if (!isAuthenticated && isProtectedRoutePath(path)) return <RouteLoader />;

    // Public routes
    if (path === '/splash') return <SplashScreen autoDismiss={false} animate={true} />;
    if (path === '/landing' || (path === '/' && !isAuthenticated)) return <LandingPage />;
    const city = cityFor(path);
    if (path === '/places' || city) return <PlacesScreen key={path} city={city} />;
    if (/^\/places\/[^/]+$/.test(path)) return <PlaceDetailsScreen />;
    if (/^\/ref\/[^/]+$/.test(path)) return <ReferralHandler />;
    if (/^\/[^/]+\/status\/[^/]+$/.test(path) || /^\/status\/[^/]+$/.test(path)) {
      return <PostDetails />;
    }
    if (/^\/checkin\/[^/]+$/.test(path)) {
      return <PostDetails />;
    }
    if (/^\/[^/]+\/(followers|followings|blocking|blocked_by|like_given|like_received|dislike_given|dislike_received|matched|view_received)$/.test(path)) {
      return <ProfileEngagementsScreen />;
    }
    if (path === '/brandkit') return <BrandkitScreen />;
    if (legalRoute) return <LegalScreen path={legalRoute} />;

    if (path === '/' || (path === '/live' && !liveEnabled)) return <HomeScreen />;
    const MemberScreen = memberScreens.get(path);
    if (MemberScreen) return <MemberScreen key={viewerId} />;

    if (/^\/invite\/[A-Za-z0-9_-]{43}$/.test(path)) return <GroupInviteScreen key={path} token={path.split('/')[2]} />;
    if (/^\/group\/[a-zA-Z][a-zA-Z0-9_]{4,31}$/.test(path)) return <GroupInviteScreen key={path} username={path.split('/')[2]} />;
    if (path === '/messages/groups' || path === '/discover/groups') return <GroupsBrowseScreen key={viewerId ?? 'guest'} />;
    if (path === '/settings/appearance' || path === '/settings/appearance/background') {
      if (!isAuthenticated) return <AuthWizard isOpen mode="inline" onClose={() => navigate('/')} />;
      return path.endsWith('/background') ? <ChatBackgroundScreen /> : <AppearanceScreen />;
    }
    if (/^\/classifieds\/[^/]+$/.test(path)) {
      return <ClassifiedDetailScreen />;
    }

    // Public profile route (must be last among dynamic routes)
    if (/^\/[^/]+$/.test(path)) {
      return <ProfileScreen />;
    }

    return isAuthenticated ? <HomeScreen /> : <LandingPage />;
  }, [isAuthReady, isAuthenticated, liveEnabled, normalizedPath, legalRoute, restoreFailed, retryAuthentication, logout, t, viewerId, navigate]);

  const activeScreen = activeDestination(normalizedPath, location.search, liveEnabled);

  React.useEffect(() => {
    if (canInstall && !previousCanInstallRef.current) {
      setShowInstallBanner(true);
    }

    if (!canInstall) {
      setShowInstallBanner(false);
    }

    previousCanInstallRef.current = canInstall;
  }, [canInstall]);

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    applyPreferredLanguage();
  }, [address.pathname]);

  React.useEffect(() => {
    if (typeof document === 'undefined') return;
    const baseLang = normalizeLanguage(i18n?.language);
    const languageTag = getLanguageTag(baseLang);
    const dir = rtlLangs.has(baseLang) ? 'rtl' : 'ltr';
    const root = document.documentElement;
    if (root.getAttribute('lang') !== languageTag) {
      root.setAttribute('lang', languageTag);
    }
    if (root.getAttribute('dir') !== dir) {
      root.setAttribute('dir', dir);
    }
  }, [i18n?.language, rtlLangs]);

  const sidebarNavItems = React.useMemo(() => [
    { id: 'pride', label: t('app.nav.home', { defaultValue: 'Pride' }), path: '/' },
    { id: 'live', label: t('app.nav.live', { defaultValue: 'Live' }), path: '/live' },
    { id: 'checkin', label: t('app.nav.checkin', { defaultValue: 'Check-In' }), path: '/checkin' },
    { id: 'nearby', label: t('app.nav.nearby'), path: '/nearby' },
    { id: 'match', label: t('app.nav.matches'), path: '/match' },
    { id: 'places', label: t('app.nav.places', { defaultValue: 'Places' }), path: '/places' },
    { id: 'classifieds', label: t('app.nav.classifieds', { defaultValue: 'İş Dünyası' }), path: '/classifieds' },
    { id: 'messages', label: t('app.nav.messages'), path: '/messages' },
    { id: 'notifications', label: t('app.nav.notifications'), path: '/notifications' },
    { id: 'wallet', label: t('wallet.title'), path: '/wallet' },
    { id: 'referrals', label: t('app.nav.referrals', { defaultValue: 'Referrals' }), path: '/referrals' },
    { id: 'settings', label: t('app.nav.settings', { defaultValue: 'Settings' }), path: '/settings' },
    { id: 'profile', label: t('app.nav.profile'), path: profilePath }
  ].filter((item) => liveEnabled || item.id !== 'live'), [liveEnabled, profilePath, t]);

  const openAuth = React.useCallback(() => {
    setIsMobileMenuOpen(false);
    setIsAuthWizardOpen(true);
  }, []);

  const handleTrendSelect = React.useCallback((trend: NormalizedTrend) => {
    if (!isAuthenticated) {
      openAuth();
      return;
    }
    if (trend?.url) {
      window.open(trend.url, '_blank', 'noopener,noreferrer');
      return;
    }

    const query = trend?.query || trend?.label;
    if (query && query.trim().length > 0) {
      navigate(`/search?q=${encodeURIComponent(query)}`);
    } else {
      navigate('/search');
    }
  }, [isAuthenticated, navigate, openAuth]);

  const navigateSidebar = (path: string) => {
    if (!isAuthenticated && isProtectedRoutePath(path)) {
      openAuth();
      return;
    }
    setIsMobileMenuOpen(false);
    navigate(path);
  };

  const openProfile = React.useCallback(() => {
    setIsMobileMenuOpen(false);
    navigate(profilePath);
  }, [navigate, profilePath]);

  const openComposer = React.useCallback(() => {
    // The lazy home route may still be loading when the button is pressed.
    navigate('/?compose=post');
  }, [navigate]);

  const dispatchShellEvent = React.useCallback((eventName: string) => {
    if (typeof window === 'undefined') {
      return;
    }
    window.dispatchEvent(new Event(eventName));
  }, []);

  const closeMobileMenu = React.useCallback(() => {
    setIsMobileMenuOpen(false);
  }, []);

  const openLanguageSelector = React.useCallback(() => {
    setIsLanguageSelectorOpen(true);
    setIsMobileMenuOpen(false);
  }, []);

  const handleLogoutConfirm = React.useCallback(() => {
    logout();
    navigate('/');
    setIsLogoutModalOpen(false);
  }, [logout, navigate]);

  const requestLogout = React.useCallback((after?: () => void) => {
    after?.();
    setIsLogoutModalOpen(true);
  }, []);

  const isLandingRoute = normalizedPath === '/landing' || (normalizedPath === '/' && !isAuthenticated);
  const isPublicPage = isLandingRoute || Boolean(legalRoute) || normalizedPath === '/brandkit';
  const isPostDetailRoute = /^\/[^/]+\/status\/[^/]+$/.test(normalizedPath) || /^\/status\/[^/]+$/.test(normalizedPath);
  const singleSegment = normalizedPath.match(/^\/([^/]+)$/)?.[1] || null;
  const isProfileShellRoute = normalizedPath === '/profile' || Boolean(!legalRoute && singleSegment && !RESERVED_SINGLE_SEGMENT_ROUTES.has(singleSegment));
  const isProfileEditRoute = isProfileShellRoute && new URLSearchParams(location.search || '').get('edit') === '1';
  const isCheckInDetailRoute = /^\/checkin\/[^/]+$/.test(normalizedPath);
  const isClassifiedDetailRoute = /^\/classifieds\/[^/]+$/.test(normalizedPath);
  const isPlaceDetailRoute = /^\/places\/[^/]+$/.test(normalizedPath);
  const profileEngagementMatch = React.useMemo(
    () => normalizedPath.match(/^\/([^/]+)\/(followers|followings|blocking|blocked_by|like_given|like_received|dislike_given|dislike_received|matched|view_received)$/),
    [normalizedPath]
  );
  const profileEngagementType = profileEngagementMatch?.[2] || null;
  const contextRouteTitle = React.useMemo(() => {
    if (normalizedPath === '/settings/appearance/background') return t('appearance.wallpaper');
    if (normalizedPath === '/settings/appearance') return t('appearance.title');
    if (isPlaceDetailRoute) return t('app.nav.places');
    if (isCheckInDetailRoute) return t('app.nav.checkin');
    if (isClassifiedDetailRoute) {
      return t('app.nav.classifieds', { defaultValue: 'Classifieds' });
    }
    if (profileEngagementType) {
      const engagementTitles: Record<string, string> = {
        followers: t('profile.followers', { defaultValue: 'Followers' }),
        followings: t('profile.following', { defaultValue: 'Following' }),
        blocking: t('profile.blocking', { defaultValue: 'Blocking' }),
        blocked_by: t('profile.blocked_by', { defaultValue: 'Blocked by' }),
        like_given: t('profile.like_given', { defaultValue: 'Likes given' }),
        like_received: t('profile.like_received', { defaultValue: 'Likes received' }),
        dislike_given: t('profile.dislike_given', { defaultValue: 'Dislikes given' }),
        dislike_received: t('profile.dislike_received', { defaultValue: 'Dislikes received' }),
        matched: t('profile.matches', { defaultValue: 'Matches' }),
        view_received: t('profile.view_received', { defaultValue: 'Profile views' }),
      };
      return engagementTitles[profileEngagementType] || t('profile.profile_tab', { defaultValue: 'Profile' });
    }
    if (normalizedPath.startsWith('/legal')) {
      return t('legal.title', { defaultValue: 'Legal' });
    }

    const routeTitles: Record<string, string> = {
      '/wallet': t('wallet.title', { defaultValue: 'Wallet' }),
      '/premium': t('premium.title', { defaultValue: 'Premium' }),
      '/settings': t('app.nav.settings'),
    };

    return routeTitles[normalizedPath] || null;
  }, [isClassifiedDetailRoute, isPlaceDetailRoute, isCheckInDetailRoute, normalizedPath, profileEngagementType, t]);
  const isContextBackRoute = (isPostDetailRoute || isClassifiedDetailRoute || Boolean(profileEngagementType) || Boolean(contextRouteTitle) || isProfileShellRoute);
  const shellBackTitle = isProfileEditRoute
    ? t('profile.edit_profile', { defaultValue: 'Edit Profile' })
    : contextRouteTitle
      ? contextRouteTitle
    : isProfileShellRoute
      ? t('profile.profile_tab', { defaultValue: 'Profile' })
    : t('post_details.title', { defaultValue: 'Post' });
  const shellBackLabel = t('post_details.back', { defaultValue: 'Back' });
  const handleShellBack = React.useCallback(() => {
    if (normalizedPath.startsWith('/settings/appearance')) {
      navigate(normalizedPath.endsWith('/background') ? '/settings/appearance' : '/settings', { replace: true });
      return;
    }
    const state = location.state as { fromPostDetails?: boolean; postId?: string; postUsername?: string; returnTo?: string } | null;
    if (isProfileEditRoute) {
      const params = new URLSearchParams(location.search || '');
      params.delete('edit');
      const nextSearch = params.toString();
      navigate(`${normalizedPath}${nextSearch ? `?${nextSearch}` : ''}`, { replace: true });
      return;
    }

    if (state?.returnTo) {
      navigate(state.returnTo, { replace: true });
      return;
    }

    if (state?.fromPostDetails && state.postId && state.postUsername) {
      navigate(`/${state.postUsername}/status/${state.postId}`, { replace: true });
      return;
    }

    if (isCheckInDetailRoute) {
      navigate('/checkin', { replace: true });
      return;
    }

    if (isClassifiedDetailRoute) {
      navigate('/classifieds', { replace: true });
      return;
    }

    if (isPlaceDetailRoute) {
      navigate('/places', { replace: true });
      return;
    }

    if (profileEngagementMatch) {
      navigate(`/${profileEngagementMatch[1]}`, { replace: true });
      return;
    }

    if (isProfileShellRoute || contextRouteTitle) {
      if (typeof window !== 'undefined' && window.history.length > 1) {
        navigate(-1);
        return;
      }
      navigate('/', { replace: true });
      return;
    }

    navigate('/', { replace: true });
  }, [contextRouteTitle, isCheckInDetailRoute, isClassifiedDetailRoute, isPlaceDetailRoute, isProfileEditRoute, isProfileShellRoute, location.search, location.state, navigate, normalizedPath, profileEngagementMatch]);
  const isAuthGateRoute = !isAuthenticated && (
    normalizedPath === '/' ||
    normalizedPath === '/home' ||
    normalizedPath === '/pride' ||
    isProtectedRoutePath(normalizedPath)
  );
  const showShellHud = !isPublicPage && !isAuthGateRoute;
  const showGuestNavigation = isAuthReady && !isAuthenticated && !isAuthGateRoute &&
    (isProfileShellRoute || normalizedPath === '/places' || isPlaceDetailRoute || !!cityFor(normalizedPath) ||
      normalizedPath === '/discover/groups' || normalizedPath === '/messages/groups' || normalizedPath.startsWith('/group/'));
  const desktop = React.useSyncExternalStore(subscribeDesktop, isDesktop, isDesktop);
  const showLeftRail = desktop && showShellHud && (isAuthenticated || showGuestNavigation);
  const showRightRail = showLeftRail && shouldShowRightSidebar;
  // Reserve both widths so full-screen maps do not move the view tabs.
  const hideImmersiveRailContent =
    (normalizedPath === '/nearby' && isNearbyImmersiveView) ||
    (normalizedPath === '/checkin' && isCheckInImmersiveView);
  const showDock = isAuthenticated && !isPublicPage && !isPostDetailRoute && !isCheckInDetailRoute &&
    normalizedPath !== '/match' && (!(isHomePerformanceRoute || normalizedPath === '/messages') || showBottomBar);


  const openNavigationMenu = React.useCallback(() => {
    setIsMobileMenuOpen(true);
  }, []);

  const mainShellClassName = isPublicPage || isAuthGateRoute || !shouldShowRightSidebar || hideImmersiveRailContent
    // Auth-gate (logged-out), landing ve geniş düzen ekranları (sağ rail'i
    // gizleyen rotalar: mesajlar, harita/liste görünümleri vb.) 600px'lik
    // feed kolonuna sıkışmamalı — aksi halde çok-sütunlu içerik kırık/boş
    // alanlı görünür. Dar, tek-sütun ekranlar (Ana Sayfa, Ayarlar, Profil…)
    // bu sınırı korur. Nearby immersive (map) modundayken de bölücü
    // çizgiler (border-x) ve 600px sınırı kaldırılır — arka plan tam ekran
    // bleed yapar.
    ? 'min-h-0 flex-1 min-w-0 overflow-hidden'
    : 'min-h-0 flex-1 min-w-0 overflow-hidden xl:max-w-[600px] xl:border-x xl:border-[var(--cv-inner-border)]';
  if (normalizedPath === '/splash') {
    return <SplashScreen autoDismiss={false} animate={true} />;
  }

  return (
    <div data-tab-bar={showDock ? 'true' : 'false'} className={`cv-app-shell overflow-hidden ${
      isHomePerformanceRoute ? 'cv-home-performance' : ''
    }`}>
      {showShellHud && <AppHeader
        title={isContextBackRoute ? shellBackTitle : sidebarNavItems.find(item => item.id === activeScreen)?.label || contextRouteTitle || DEFAULT_APP_NAME}
        leading={<button type="button" className="cv-icon-button" onClick={isContextBackRoute ? handleShellBack : openNavigationMenu} aria-label={isContextBackRoute ? shellBackLabel : t('app.sidebar.primary')}>
          {isContextBackRoute ? <ArrowLeft aria-hidden="true" /> : <Menu aria-hidden="true" />}
        </button>}
        actions={<>
          {isAuthenticated && <button type="button" className="cv-icon-button" onClick={normalizedPath === '/classifieds' ? () => dispatchShellEvent('cv:classifieds-open-create') : openComposer} aria-label={normalizedPath === '/classifieds' ? t('classifieds.new_job_listing') : t('create_post.title')}><Plus aria-hidden="true" /></button>}
          {showGuestNavigation && isContextBackRoute && <span className="xl:hidden">
            <button type="button" className="cv-icon-button" onClick={openNavigationMenu} aria-label={t('app.sidebar.primary')} aria-haspopup="dialog" aria-expanded={isMobileMenuOpen}>
              <Menu aria-hidden="true" />
            </button>
          </span>}
          <button type="button" className="cv-icon-button" onClick={isAuthenticated ? openProfile : openAuth} aria-label={isAuthenticated ? t('app.view_profile') : t('auth.sign_in')}>
            {user ? <AvatarImage user={user} variant="icon" alt="" className="h-8 w-8 rounded-full object-cover" /> : <User aria-hidden="true" />}
          </button>
        </>}
      />}
      {isAuthenticated && !isPublicPage && <PhotoRequestNotice />}
      {/* Main application columns */}
      <div
        className={`cv-shell-columns max-h-[100dvh] w-full flex mx-auto min-h-[100dvh] overflow-y-hidden overflow-x-hidden scrollbar-hide gap-0 ${isPublicPage ? '' : isPostDetailRoute ? 'max-w-[1265px] px-0 xl:px-6' : 'max-w-[1265px] px-4 md:px-6'}`}
      >

          {/* Left Rail — persistent primary navigation (desktop) */}
          {showLeftRail && (
            <aside className="relative z-10 cv-desktop-navigation hidden shrink-0 pt-4 xl:flex xl:w-[275px]">
              {!hideImmersiveRailContent && (
              <nav aria-label={t('app.sidebar.primary', { defaultValue: 'Discover' })} className="flex h-[calc(100vh-6rem)] w-full flex-col overflow-hidden pb-6 pr-3">
                <div className="cv-nav-grid min-h-0 flex-1 overflow-y-auto no-scrollbar">
                  {sidebarNavItems.map((item) => {
                    const isActive = activeScreen === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => navigateSidebar(item.path)}
                        title={item.label}
                        aria-current={isActive ? 'page' : undefined}
                        className={`cv-nav-tile ${
                          isActive
                            ? 'bg-[var(--cv-surface-3)] font-bold text-[var(--color-brand)]'
                            : 'cv-row-interactive font-medium'
                        } ${!isActive && (theme === 'dark' ? 'text-zinc-100' : 'text-slate-900')}`}
                      >
                        <IllustratedIcon name={`nav-${item.id}`} className="cv-nav-art" />
                        <span className="cv-nav-label">{item.label}</span>
                      </button>
                    );
                  })}
                </div>

                {isAuthenticated ? (
                <div className="shrink-0 pt-2">
                <button
                  type="button"
                  onClick={openComposer}
                  className="sky-gradient flex h-12 w-full items-center justify-center gap-2 rounded-[12px] font-black text-white shadow-lg shadow-brand/30 transition-transform hover:scale-[1.02] active:scale-95 [outline:none]"
                >
                  <Plus className="h-5 w-5" />
                  <span>{t('create_post.title')}</span>
                </button>

                {/* Profile cell — pinned at the very bottom of the rail */}
                <div className="relative mt-3">
                  <AnimatePresence>
                    {isRailProfileMenuOpen && (
                      <>
                        <div
                          className="fixed inset-0 z-40 cursor-default"
                          onClick={() => setIsRailProfileMenuOpen(false)}
                        />
                        <motion.div
                          initial={{ opacity: 0, y: 8, scale: 0.98 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: 8, scale: 0.98 }}
                          transition={{ duration: 0.16 }}
                          className={`absolute bottom-full left-0 z-50 mb-2 w-[260px] overflow-hidden rounded-2xl border py-2 ${theme === 'dark'
                            ? 'border-white/10 bg-zinc-900 shadow-2xl shadow-black/50'
                            : 'border-slate-200 bg-white shadow-xl shadow-slate-950/10'
                            }`}
                        >
                          <button
                            type="button"
                            onClick={() => { setIsRailProfileMenuOpen(false); openProfile(); }}
                            className={`flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-semibold ${theme === 'dark' ? 'text-white hover:bg-[var(--cv-list-hover)]' : 'text-slate-900 hover:bg-[var(--cv-list-hover)]'}`}
                          >
                            <User className="h-4 w-4 shrink-0" />
                            <span className="truncate">{t('app.view_profile', { defaultValue: 'Profile' })}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => { setIsRailProfileMenuOpen(false); navigate('/settings'); }}
                            className={`flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-semibold ${theme === 'dark' ? 'text-white hover:bg-[var(--cv-list-hover)]' : 'text-slate-900 hover:bg-[var(--cv-list-hover)]'}`}
                          >
                            <SettingsIcon className="h-4 w-4 shrink-0" />
                            <span className="truncate">{t('app.nav.settings', { defaultValue: 'Settings' })}</span>
                          </button>
                          <div className={`mx-4 my-1 h-px ${theme === 'dark' ? 'bg-white/10' : 'bg-slate-200'}`} />
                          <button
                            type="button"
                            onClick={() => requestLogout(() => setIsRailProfileMenuOpen(false))}
                            className={`flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-semibold ${theme === 'dark' ? 'text-red-400 hover:bg-[var(--cv-list-hover)]' : 'text-red-600 hover:bg-[var(--cv-list-hover)]'}`}
                          >
                            <LogOut className="h-4 w-4 shrink-0" />
                            <span className="truncate">{t('app.logout', { defaultValue: 'Log out' })}</span>
                          </button>
                        </motion.div>
                      </>
                    )}
                  </AnimatePresence>
                  <button
                    type="button"
                    onClick={() => setIsRailProfileMenuOpen((v) => !v)}
                    aria-haspopup="menu"
                    aria-expanded={isRailProfileMenuOpen}
                    title={displayName}
                    className="cv-row-interactive flex w-full items-center gap-3 rounded-[12px] p-3 text-left [outline:none]"
                  >
                    {user ? (
                      <AvatarImage user={user} variant="icon" alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" />
                    ) : (
                      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${theme === 'dark' ? 'bg-white/10 text-zinc-300' : 'bg-slate-200 text-slate-500'}`}>
                        <User className="h-5 w-5" />
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate text-[15px] font-bold leading-tight ${theme === 'dark' ? 'text-white' : 'text-slate-900'}`}>
                        {displayName}
                      </span>
                      <span className={`block truncate text-sm leading-tight ${theme === 'dark' ? 'text-zinc-400' : 'text-slate-500'}`}>
                        @{username}
                      </span>
                    </span>
                    <MoreHorizontal className={`h-5 w-5 shrink-0 ${theme === 'dark' ? 'text-zinc-400' : 'text-slate-500'}`} />
                  </button>
                </div>
                </div>
                ) : (
                  <button type="button" className="cv-btn cv-btn-primary mt-2 min-h-11 w-full shrink-0" onClick={openAuth}>
                    {t('auth.sign_in')}
                  </button>
                )}
              </nav>
              )}
            </aside>
          )}

          {/* Middle Section */}
          <main className={`${mainShellClassName} ${isPublicPage || isAuthGateRoute ? '' : 'cv-center-col'}`}>
            <ChunkErrorBoundary key={normalizedPath}>
              <Suspense fallback={<RouteLoader />}>
                <div className="cv-interface-screen" data-screen={normalizedPath}>{routeElement}</div>
              </Suspense>
            </ChunkErrorBoundary>
          </main>

          {/* Right Sidebar - Fixed */}
          {/* Hide right sidebar on messages and notifications routes for better UX */}
          {showRightRail && (
            <aside className="cv-right-sidebar relative z-10 hidden w-[350px] shrink-0 pt-4 xl:block">
              {!hideImmersiveRailContent && (
              <div className="sticky top-0 flex flex-col h-full w-[350px] py-2 pl-3 overflow-hidden">
                {showSidebarInstallCard && (
                  <div className="mb-4">
                    <PwaInstallPrompt variant="card" />
                  </div>
                )}

                <div className="h-full overflow-y-auto no-scrollbar pr-1">
                  <TrendsPanel limit={10} onTrendSelect={handleTrendSelect} />
                </div>
                <p className="cv-app-version shrink-0 pt-2" dir="ltr">{DEFAULT_APP_NAME} {__APP_VERSION__}</p>
              </div>
              )}
            </aside>
          )}

          {/* Persistent navigation contains destinations; creation stays in the toolbar. */}
          {showDock && <AppTabBar label={t('app.sidebar.primary', { defaultValue: 'Discover' })} items={[
            { id: 'pride', label: t('app.nav.home'), icon: Home, active: activeScreen === 'pride', onSelect: () => navigate('/') },
            { id: 'nearby', label: t('app.nav.nearby'), icon: MapPin, active: activeScreen === 'nearby', onSelect: () => navigate('/nearby') },
            { id: 'messages', label: t('app.nav.messages'), icon: MessageCircle, active: activeScreen === 'messages', onSelect: () => navigate('/messages') },
            { id: 'profile', label: t('app.nav.profile'), icon: User, active: activeScreen === 'profile', onSelect: openProfile },
            { id: 'more', label: t('app.nav.more', { defaultValue: 'More' }), icon: MoreHorizontal, active: isMobileMenuOpen, onSelect: openNavigationMenu },
          ]} />}

          {isMobileMenuOpen && <Sheet isOpen onClose={closeMobileMenu} title={t('app.sidebar.primary', { defaultValue: 'Discover' })}>
            <GroupedSection>
              {isAuthenticated
                ? <ListRow title={displayName} description={`@${username}`} onClick={openProfile} icon={user ? <AvatarImage user={user} variant="icon" alt="" className="h-8 w-8 rounded-full object-cover" /> : <User />} />
                : <ListRow title={t('auth.sign_in')} icon={<User />} onClick={openAuth} />}
            </GroupedSection>
            <nav aria-label={t('app.sidebar.primary')}>
              <GroupedSection>
                {sidebarNavItems.filter(item => !isAuthenticated || item.id !== 'profile').map(item => <ListRow key={item.id} title={item.label} selected={activeScreen === item.id} icon={<IllustratedIcon name={`nav-${item.id}`} className="h-8 w-8" />} onClick={() => navigateSidebar(item.path)} />)}
              </GroupedSection>
            </nav>
            <GroupedSection>
              <ListRow title={theme === 'dark' ? t('app.light_mode') : t('app.dark_mode')} icon={theme === 'dark' ? <Sun /> : <Moon />} onClick={toggleTheme} />
              <ListRow title={t('app.language')} value={languageDisplay} icon={<Globe />} onClick={openLanguageSelector} />
              {isAuthenticated && <ListRow title={t('app.logout')} destructive icon={<LogOut />} onClick={() => requestLogout(closeMobileMenu)} />}
            </GroupedSection>
            <p className="cv-app-version" dir="ltr">{DEFAULT_APP_NAME} {__APP_VERSION__}</p>
          </Sheet>}
      </div>

      {/* Auth Wizard */}
      {isAuthWizardOpen && <AuthWizard isOpen onClose={() => setIsAuthWizardOpen(false)} />}

      {showInstallBanner && (
        <PwaInstallPrompt
          variant="floating"
          position="bottom-right"
          onDismiss={handleBannerDismiss}
          onInstalled={handleBannerDismiss}
        />
      )}

      {/* LanguageSelector */}
      <LanguageSelector isOpen={isLanguageSelectorOpen} onClose={() => setIsLanguageSelectorOpen(false)} />

      <ConfirmationModal
        isOpen={isLogoutModalOpen}
        onClose={() => setIsLogoutModalOpen(false)}
        onConfirm={handleLogoutConfirm}
        title={t('app.logout_confirmation_title', { defaultValue: 'Confirm Logout' })}
        message={t('app.logout_confirmation_message', { defaultValue: 'Are you sure you want to log out?' })}
        confirmText={t('app.logout', { defaultValue: 'Logout' })}
        cancelText={t('app.cancel', { defaultValue: 'Cancel' })}
        variant="danger"
        icon={<LogOut className="w-6 h-6 text-red-500" />}
      />
    </div>
  );
}

function App() {
  return (
    <PwaInstallProvider>
      <AppContent />
    </PwaInstallProvider>
  );
}

export default App;
