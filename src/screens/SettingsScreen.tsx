import './settings.css';
import AnimatedEmptyState from '@/components/ui/AnimatedEmptyState';
import { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import SearchField from '@/components/ui/SearchField';
import { useSEO } from '../hooks/useSEO';
import {
    Bell,
    Crown,
    Eye,
    EyeOff,
    Trash2,
    ChevronRight,
    MapPin,
    MessageSquare,
    AlertTriangle,
    Moon,
    Sun,
    Languages,
    LogOut,
    FileText,
    ShieldCheck,
    Lightbulb,
      Palette,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import i18n from '../i18n';
import { useTheme } from '../contexts/ThemeContext';
import { useSettings } from '../contexts/SettingsContext';
import { usePremiumAccess } from '@/hooks/usePremiumAccess';
import { useAuth } from '../contexts/AuthContext';
import { useNavigate } from '@/router';
import { api } from '../services/api';
import { openExternalUrl } from '../platform/runtime';
import { allowBrowserNotifications, browserPermission, permissionChanged } from '@/services/browserNotifications';
import { currentCredential } from '@/services/browserSession';
import { getSafeImageURLEx } from '../helpers/helpers';
import ConfirmationModal from '../components/ui/ConfirmationModal';
import LanguageSelectorModal from '../components/ui/LanguageSelector';
import { SwitchIndicator } from '../components/ui/Switch';
import { GroupedSection, ListRow } from '@/components/ui/Interface';
import type { SettingName } from '../appSettings';

type AccountFlag = 'hide_online_status' | 'hide_nearby' | 'mute_push_notifications' | 'mute_chat_notifications';

interface IOSRowDef {
    key: string;
    icon: React.ElementType;
    label: string;
    subtitle?: string;
    value?: string;
    toggleKey?: SettingName;
    switchOn?: boolean;
    onSwitch?: () => void;
    onClick?: () => void;
    danger?: boolean;
    centered?: boolean;
}

interface IOSGroupDef {
    key: string;
    title?: string;
    footer?: string;
    rows: IOSRowDef[];
}

export default function SettingsScreen() {
    const { t } = useTranslation('common');
    const { theme, toggleTheme } = useTheme();
    const { settings, setOption } = useSettings();
    const { logout, user, updateUser, token } = useAuth();
    const navigate = useNavigate();
    const { premiumFeatureEnabled } = usePremiumAccess();

    const [isLangModalOpen, setIsLangModalOpen] = useState(false);
    const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
    const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');

    const saving = useRef(false);
    const deleting = useRef(false);
    const [busyFlag, setBusyFlag] = useState<AccountFlag | null>(null);
    const [notice, setNotice] = useState('');
    const [permission, setPermission] = useState(browserPermission);
    const pushEnabled = user?.mute_push_notifications !== true && permission === 'granted';
    const isDark = theme === 'dark';

    useEffect(() => {
        const refresh = () => setPermission(browserPermission());
        window.addEventListener('focus', refresh);
        return () => window.removeEventListener('focus', refresh);
    }, []);

    const changeAccountFlag = useCallback(async (field: AccountFlag, value: boolean) => {
        if (!user || !token || saving.current) return;
        saving.current = true;
        setBusyFlag(field);
        setNotice('');
        try {
            if (field === 'mute_push_notifications' && !value && !await allowBrowserNotifications()) {
                setNotice(t('account_controls.allow_notifications'));
                return;
            }
            if (currentCredential().token !== token) return;
            const result = await api.updateProfile({ [field]: value });
            const account = result?.user;
            if (String(account?.public_id) !== String(user.public_id) || account?.[field] !== value) {
                throw new Error('Missing account setting acknowledgement');
            }
            updateUser({ [field]: value });
            if (field === 'mute_push_notifications') {
                setPermission(browserPermission());
                window.dispatchEvent(new Event(permissionChanged));
            }
        } catch {
            setNotice(t('post_feed.error_description'));
        } finally {
            saving.current = false;
            setBusyFlag(null);
        }
    }, [token, user, updateUser, t]);

    useSEO({
        title: 'Settings',
        description: 'Manage your CoolVibes account settings, privacy, notifications, and preferences.',
        canonical: '/settings',
        noindex: true,
    });

    const handleToggle = useCallback((key: SettingName) => {
        setOption(key, !(settings[key]));
    }, [settings, setOption]);

    const handleDeleteProfile = async () => {
        if (deleting.current) return;
        deleting.current = true;
        setNotice('');
        try {
            await api.handleDeleteProfile();
            logout();
            navigate('/', { replace: true });
        } catch {
            setIsDeleteModalOpen(false);
            setNotice(t('post_feed.error_description'));
        } finally {
            deleting.current = false;
        }
    };

    const handleLogoutConfirm = useCallback(() => {
        logout();
        setIsLogoutModalOpen(false);
        navigate('/', { replace: true });
    }, [logout, navigate]);

    const handleDataRequest = useCallback(() => {
        if (typeof window === 'undefined') return;
        openExternalUrl('mailto:privacy@coolvibes.gay');
    }, []);

    const handleOpenPrivacyManager = useCallback(() => {
        navigate('/legal/privacy');
    }, [navigate]);

    const handleOpenProfile = useCallback(() => {
        navigate('/profile');
    }, [navigate]);

    const groups: IOSGroupDef[] = useMemo(() => ([
        ...(premiumFeatureEnabled ? [{
            key: 'premium',
            rows: [{
                key: 'premium-membership',
                icon: Crown,
                label: t('premium.badge'),
                onClick: () => navigate('/premium'),
            }],
        }] : []),
        {
            key: 'appearance',
            title: t('settings.appearance', { defaultValue: 'Appearance' }),
            rows: [
                {
                    key: 'appearance-options',
                    icon: Palette,
                    label: t('appearance.title'),
                    subtitle: t('appearance.color_theme'),
                    onClick: () => navigate('/settings/appearance'),
                },
                {
                    key: 'dark-mode',
                    icon: isDark ? Moon : Sun,
                    label: t('settings.dark_mode', { defaultValue: 'Dark Mode' }),
                    subtitle: isDark
                        ? t('settings.dark_mode_on', { defaultValue: 'Currently using Dark' })
                        : t('settings.dark_mode_off', { defaultValue: 'Currently using Light' }),
                    switchOn: isDark,
                    onSwitch: toggleTheme,
                },
                {
                    key: 'dock-tips',
                    icon: Lightbulb,
                    label: t('settings.navigation_tips', { defaultValue: 'Dock tips' }),
                    subtitle: t('settings.navigation_tips_description', { defaultValue: 'Show navigation guides above the dock' }),
                    toggleKey: 'showDockTips',
                },
                {
                    key: 'language',
                    icon: Languages,
                    label: t('settings.language', { defaultValue: 'Language' }),
                    subtitle: i18n.language.toUpperCase(),
                    onClick: () => setIsLangModalOpen(true),
                },
            ],
        },
        {
            key: 'notifications',
            title: t('settings.notifications.title', { defaultValue: 'Notifications' }),
            footer: t('settings.notifications_footer', { defaultValue: 'You can change how you are notified at any time.' }),
            rows: [
                {
                    key: 'push',
                    icon: Bell,
                    label: t('settings.push_notifications', { defaultValue: 'Push Notifications' }),
                    subtitle: t('settings.push_notifications_sub', { defaultValue: 'Get notified in real-time' }),
                    switchOn: pushEnabled,
                    onSwitch: () => void changeAccountFlag('mute_push_notifications', pushEnabled),
                },
                {
                    key: 'messages',
                    icon: MessageSquare,
                    label: t('settings.chat_notifications', { defaultValue: 'Messages' }),
                    subtitle: t('settings.chat_notifications_sub', { defaultValue: 'New message alerts' }),
                    switchOn: !user?.mute_chat_notifications,
                    onSwitch: () => void changeAccountFlag('mute_chat_notifications', !user?.mute_chat_notifications),
                },
            ],
        },
        {
            key: 'privacy',
            title: t('settings.privacy', { defaultValue: 'Privacy' }),
            footer: t('settings.privacy_footer', { defaultValue: 'Blurred photos stay hidden until you choose to reveal them.' }),
            rows: [
                {
                    key: 'blur',
                    icon: settings.blurPhotos ? EyeOff : Eye,
                    label: t('settings.blur_photos', { defaultValue: 'Blur Photos in Posts' }),
                    subtitle: settings.blurPhotos
                        ? t('settings.blur_photos_on', { defaultValue: 'Photos are blurred' })
                        : t('settings.blur_photos_off', { defaultValue: 'Photos are clear' }),
                    toggleKey: 'blurPhotos',
                },
                {
                    key: 'nearby',
                    icon: MapPin,
                    label: t('account_controls.nearby'),
                    switchOn: !user?.hide_nearby,
                    onSwitch: () => void changeAccountFlag('hide_nearby', !user?.hide_nearby),
                },
                {
                    key: 'online',
                    icon: user?.hide_online_status ? EyeOff : Eye,
                    label: t('settings.online_status', { defaultValue: 'Online Status' }),
                    subtitle: t('settings.online_status_sub', { defaultValue: "Let others know you're here" }),
                    switchOn: !user?.hide_online_status,
                    onSwitch: () => void changeAccountFlag('hide_online_status', !user?.hide_online_status),
                },
            ],
        },
        {
            key: 'gdpr',
            title: t('settings.gdpr.title', { defaultValue: 'Personal Data & GDPR' }),
            footer: t('settings.gdpr.footer', { defaultValue: 'You own your data. Export it or manage permissions anytime.' }),
            rows: [
                {
                    key: 'data-request',
                    icon: FileText,
                    label: t('settings.gdpr.request_title', { defaultValue: 'Data Request' }),
                    subtitle: t('settings.gdpr.request_subtitle', { defaultValue: 'Request a copy of the personal data we hold about you.' }),
                    onClick: handleDataRequest,
                },
                {
                    key: 'privacy-manager',
                    icon: ShieldCheck,
                    label: t('settings.gdpr.manager_title', { defaultValue: 'Open Privacy Manager' }),
                    subtitle: t('settings.gdpr.manager_subtitle', { defaultValue: 'You can manage your GDPR permissions in the Privacy Manager.' }),
                    onClick: handleOpenPrivacyManager,
                },
            ],
        },
        {
            key: 'signout',
            rows: [
                {
                    key: 'logout',
                    icon: LogOut,
                    label: t('settings.logout', { defaultValue: 'Log Out' }),
                    danger: true,
                    centered: true,
                    onClick: () => setIsLogoutModalOpen(true),
                },
            ],
        },
        {
            key: 'delete',
            footer: t('settings.account.delete_description'),
            rows: [
                {
                    key: 'delete-account',
                    icon: Trash2,
                    label: t('settings.account.delete_button'),
                    danger: true,
                    centered: true,
                    onClick: () => setIsDeleteModalOpen(true),
                },
            ],
        },
    ]), [t, premiumFeatureEnabled, isDark, settings.blurPhotos, user, pushEnabled, changeAccountFlag, navigate, toggleTheme, handleDataRequest, handleOpenPrivacyManager]);

    const normalizedQuery = searchQuery.trim().toLocaleLowerCase('tr');
    const visibleGroups = useMemo(() => {
        if (!normalizedQuery) return groups;
        return groups
            .map((group) => ({
                ...group,
                rows: group.rows.filter((row) =>
                    `${row.label} ${row.subtitle ?? ''}`.toLocaleLowerCase('tr').includes(normalizedQuery),
                ),
            }))
            .filter((group) => group.rows.length > 0);
    }, [groups, normalizedQuery]);

    const pageBg = 'bg-[var(--cv-page-bg)]';
    const groupBg = 'bg-[var(--cv-card-bg-solid)]';
    const secondaryColor = 'text-[var(--cv-neutral-2)]';
    const chevronColor = 'text-[var(--cv-neutral-3)]';
    const rowHover = 'hover:bg-[var(--cv-surface-2-hover)]';

    const displayName = user?.displayname || user?.username || '';
    const avatarUrl = getSafeImageURLEx((user as any)?.public_id, (user as any)?.avatar, 'icon')
      || user?.profile_image_url
      || '';

    return (
        <div className={`cv-settings-page skyline-page-scroll w-full ${pageBg} text-[var(--cv-neutral-1)]`}>
            <div className="mx-auto flex min-h-full w-full max-w-5xl flex-col px-4 pb-10 pt-4 md:px-6">
                <div className="cv-settings-top">
                    <SearchField value={searchQuery} onChange={setSearchQuery} label={t('app.search_placeholder', { defaultValue: 'Ara' })} />
                </div>

                {/* iOS Apple-Account style profile cell */}
                {!normalizedQuery && (
                    <div className={`cv-settings-account mt-5 overflow-hidden rounded-[12px] ${groupBg}`}>
                        <button
                            type="button"
                            onClick={handleOpenProfile}
                            className={`flex w-full items-center gap-3 px-4 py-3 text-start transition-all duration-150 active:opacity-60 ${rowHover}`}
                        >
                            {avatarUrl ? (
                                <img src={avatarUrl} alt="" className="h-[58px] w-[58px] shrink-0 rounded-full object-cover" />
                            ) : (
                                <span className="flex h-[58px] w-[58px] shrink-0 items-center justify-center rounded-full bg-brand text-[1.412rem] font-semibold text-white">
                                    {(displayName || '?').charAt(0).toUpperCase()}
                                </span>
                            )}
                            <span className="min-w-0 flex-1">
                                <span className={`block truncate text-[1.176rem] leading-tight ${isDark ? 'text-white' : 'text-black'}`}>
                                    {displayName}
                                </span>
                                <span className={`mt-0.5 block truncate text-[0.765rem] ${secondaryColor}`}>
                                    {user?.username ? `@${user.username}` : t('settings.profile_subtitle', { defaultValue: 'CoolVibes Account' })}
                                </span>
                            </span>
                            <ChevronRight size={20} className={`shrink-0 ${chevronColor}`} />
                        </button>
                    </div>
                )}

                {notice && <p role="alert" className="cv-field-error mt-3">{notice}</p>}
                <div className="mt-5 flex flex-col gap-5" aria-busy={busyFlag !== null}>
                    {visibleGroups.map(group => <GroupedSection key={group.key} title={group.title} footer={group.footer}>
                        {group.rows.map(row => {
                            const RowIcon = row.icon;
                            const checked = row.toggleKey ? !!settings[row.toggleKey] : !!row.switchOn;
                            const hasSwitch = !!row.toggleKey || !!row.onSwitch;
                            const toggle = () => row.toggleKey ? handleToggle(row.toggleKey) : row.onSwitch?.();
                            return <ListRow key={row.key} icon={!row.centered ? <RowIcon /> : undefined} title={row.label} description={row.subtitle} value={row.value} destructive={row.danger} onClick={hasSwitch ? toggle : row.onClick} checked={hasSwitch ? checked : undefined} accessory={hasSwitch ? <SwitchIndicator checked={checked} /> : undefined} />;
                        })}
                    </GroupedSection>)}
                    {normalizedQuery && visibleGroups.length === 0 && (
                        <AnimatedEmptyState compact title={t('search.no_results')} />
                    )}
                </div>
            </div>

            <LanguageSelectorModal
                isOpen={isLangModalOpen}
                onClose={() => setIsLangModalOpen(false)}
            />

            <ConfirmationModal
                isOpen={isLogoutModalOpen}
                onClose={() => setIsLogoutModalOpen(false)}
                onConfirm={handleLogoutConfirm}
                title={t('settings.logout_confirm_title', { defaultValue: 'Log Out?' })}
                message={t('settings.logout_confirm_message', { defaultValue: 'Are you sure you want to sign out? You will need to login again to access your profile.' })}
                confirmText={t('settings.logout', { defaultValue: 'Log Out' })}
                cancelText={t('common.cancel', { defaultValue: 'Cancel' })}
                variant="danger"
                icon={<AlertTriangle className="text-white" />}
            />

            <ConfirmationModal
                isOpen={isDeleteModalOpen}
                onClose={() => setIsDeleteModalOpen(false)}
                onConfirm={handleDeleteProfile}
                title={t('settings.account.delete_confirm_title')}
                message={t('settings.account.delete_confirm_message')}
                confirmText={t('settings.account.delete_button')}
                cancelText={t('common.cancel', { defaultValue: 'Cancel' })}
                variant="danger"
                icon={<AlertTriangle className="text-white" />}
            />
        </div>
    );
}
