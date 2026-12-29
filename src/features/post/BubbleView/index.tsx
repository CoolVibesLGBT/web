import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAtom } from 'jotai';
import { globalState } from '../../../state/nearby'; // atomun tanımlı olduğu dosya
import { profileAge } from '../../../helpers/helpers';
import { ActionBar } from '../../profile/UserCard/ActionBar';
import { useTheme } from '@/contexts/ThemeContext';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from '@/router';
import { AnimatePresence, motion } from 'framer-motion';
import { useWebGLSphere } from '../../../hooks/useWebGLSphere';
interface BubbleUser {
    id: string;
    public_id: string;
    username: string;
    age?: number;
    date_of_birth?: string;
    [key: string]: unknown;
}

type BubbleViewProps = {
    users?: any[];
    onUserSelect?: (user: BubbleUser) => void;
};

export default function BubbleView({ users: externalUsers, onUserSelect }: BubbleViewProps) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const [state] = useAtom(globalState);

    const [isMoving, setIsMoving] = useState(false);

    const { t } = useTranslation('common');
    const navigate = useNavigate();
    const location = useLocation();
    const [activeUser, setActiveUser] = useState<BubbleUser | null>(null);

    useEffect(() => {
        const handleUserBlocked = (e: Event) => {
            const customEvent = e as CustomEvent<{ userId: string }>;
            const blockedId = customEvent.detail?.userId;
            if (activeUser && (activeUser.public_id === blockedId || activeUser.id === blockedId)) {
                setActiveUser(null);
            }
        };
        window.addEventListener('userBlocked', handleUserBlocked);
        return () => window.removeEventListener('userBlocked', handleUserBlocked);
    }, [activeUser]);

    const users = useMemo(() => {
        if (Array.isArray(externalUsers)) {
            return externalUsers;
        }
        return state.nearbyUsers;
    }, [externalUsers, state.nearbyUsers]);

    const handleActiveItemChange = useCallback((index: number) => {
        const itemIndex = index % users.length;
        setActiveUser(users[itemIndex] as BubbleUser);
    }, [users]);

    const openProfile = useCallback((profile: BubbleUser | null | undefined) => {
        if (!profile?.username) return;
        const returnTo = `${location.pathname}${location.search || ''}`;
        navigate(`/${encodeURIComponent(profile.username)}`, { state: { returnTo } });
    }, [location.pathname, location.search, navigate]);

    const handleOpenProfile = useCallback(() => {
        if (!activeUser) return;
        if (onUserSelect) {
            onUserSelect(activeUser);
        } else {
            openProfile(activeUser);
        }
    }, [activeUser, onUserSelect, openProfile]);

    const handleItemSelect = useCallback((index: number) => {
        const selectedUser = users[index % users.length] as BubbleUser | undefined;
        setActiveUser(selectedUser ?? null);
        if (!selectedUser) return;
        if (onUserSelect) {
            onUserSelect(selectedUser);
        } else {
            openProfile(selectedUser);
        }
    }, [onUserSelect, openProfile, users]);

    const { theme } = useTheme();
    const sphereMinAlpha = theme === 'dark' ? 0.1 : 0.4;

    useWebGLSphere(canvasRef as React.RefObject<HTMLCanvasElement>, users, handleActiveItemChange, setIsMoving, handleItemSelect, sphereMinAlpha);
    return (
        <div style={{ position: 'relative', width: '100%', height: '100%' }}>
            <canvas id="infinite-grid-menu-canvas" ref={canvasRef} />
            <AnimatePresence>
                {activeUser && !isMoving && (
                    <motion.div
                        className="absolute bottom-0 left-0 right-0 h-1/4 md:h-1/5 flex flex-col items-center justify-center"
                        initial={{ opacity: 0, y: 50 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 50 }}
                        transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
                    >
                        <div className={` w-full max-w-sm flex flex-col gap-2 items-center justify-center text-center`}>
                            <button
                                type="button"
                                onClick={handleOpenProfile}
                                className="text-md cursor-pointer rounded-full px-3 py-1 font-bold transition-colors hover:text-sky-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
                                aria-label={t('app.view_profile') + ' ' + activeUser.username}
                            >
                                {activeUser.username}
                                {profileAge(activeUser) !== null && (
                                    <span className="font-light"> {profileAge(activeUser)}</span>
                                )}
                            </button>
                            <ActionBar mode="bubble" user={activeUser} />
                        </div>
                    </motion.div>)}
            </AnimatePresence>
        </div>
    );
}
