import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from '@/router';
import { api } from '@/services/api';
import { calculateAge } from '@/helpers/helpers';
import type { VibeItem as Vibe } from '@/state/vibes';
import { ActionBar } from './ActionBar';

interface VibeAuthor {
    id?: string | number;
    public_id?: string | number;
    username?: string;
    displayname?: string;
}

export function VibeItem({ vibe }: { vibe: Vibe }) {
    const navigate = useNavigate();
    const { t } = useTranslation('common');
    const author = vibe.author as VibeAuthor | undefined;
    const rawPeerId = author?.public_id || author?.id;
    const peerId = rawPeerId == null ? '' : String(rawPeerId);
    const [messagePending, setMessagePending] = useState(false);
    const [messageError, setMessageError] = useState(false);
    const requestInProgress = useRef(false);
    const mounted = useRef(false);
    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; };
    }, []);

    const handleLike = async () => {
        try {
            await api.handlePostLike(vibe.id);
        } catch (error) {
            console.error('Error toggling like:', error);
        }
    };

    const handleMessage = async () => {
        if (!peerId || requestInProgress.current) return;
        requestInProgress.current = true;
        setMessagePending(true);
        setMessageError(false);
        try {
            const { chat } = await api.createChat([peerId], 'private') as { chat?: { id?: string } };
            if (!chat?.id || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(chat.id)) {
                throw new Error('Missing chat ID');
            }
            if (mounted.current) {
                navigate('/messages', {
                    state: {
                        openChat: chat.id,
                        publicId: peerId,
                        userId: peerId,
                        username: author?.username || vibe.username,
                        displayName: author?.displayname,
                        avatarUrl: vibe.avatar,
                    },
                });
            }
        } catch {
            if (mounted.current) setMessageError(true);
        } finally {
            requestInProgress.current = false;
            if (mounted.current) setMessagePending(false);
        }
    };

    const age = vibe.date_of_birth ? calculateAge(vibe.date_of_birth) : null;
    return (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-end justify-between p-4 sm:p-6">
            <div className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/70 via-black/40 to-transparent" />
            <div className="pointer-events-auto z-10 min-w-0 flex-1 self-end">
                <h2 className="text-2xl font-bold text-white drop-shadow-lg sm:text-3xl">
                    {vibe.username}
                    {age !== null && Number.isFinite(age) && <span className="ml-2 text-xl font-light sm:text-2xl">{age}</span>}
                </h2>
                {messageError && <p role="alert" className="mt-2 rounded-lg bg-black/75 px-3 py-2 text-sm text-white">{t('chat_actions.action_failed')}</p>}
            </div>
            <div className="pointer-events-auto z-10 shrink-0">
                <ActionBar
                    avatarUrl={vibe.avatar}
                    onLike={() => void handleLike()}
                    onMessage={() => void handleMessage()}
                    messageDisabled={!peerId || messagePending}
                    messagePending={messagePending}
                    openProfile={() => { if (author?.username) navigate('/' + author.username); }}
                />
            </div>
        </div>
    );
}
