import { useRef } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { VibeItem } from '@/state/vibes';

export default function NativeVibeMedia({ vibe, attempt, isMuted, canGoBack, canGoForward, onStep, onMediaState }: {
    vibe: VibeItem;
    attempt: number;
    isMuted: boolean;
    canGoBack: boolean;
    canGoForward: boolean;
    onStep: (direction: -1 | 1) => void;
    onMediaState: (loading: boolean, failed?: boolean) => void;
}) {
    const { t } = useTranslation('common');
    const touchStart = useRef<number | null>(null);
    const lastWheel = useRef(0);
    const buttonClass = 'grid h-11 w-11 place-items-center rounded-full border border-white/20 bg-black/60 text-white disabled:opacity-35';
    return (
        <div className="absolute inset-0 touch-pan-x"
            onPointerDown={event => { touchStart.current = event.pointerType === 'touch' ? event.clientY : null; }}
            onPointerUp={event => {
                const start = touchStart.current;
                touchStart.current = null;
                if (start !== null && Math.abs(event.clientY - start) > 50) onStep(event.clientY < start ? 1 : -1);
            }}
            onPointerCancel={() => { touchStart.current = null; }}
            onWheel={event => {
                const now = performance.now();
                if (!event.deltaY || now - lastWheel.current < 400) return;
                lastWheel.current = now;
                onStep(event.deltaY > 0 ? 1 : -1);
            }}>
            {vibe.mediaType === 'video' ? (
                <video key={`${vibe.id}:${attempt}`} src={vibe.mediaUrl} poster={vibe.posterUrl}
                    className="h-full w-full object-contain pb-20" autoPlay loop playsInline controls muted={isMuted}
                    onLoadedData={() => onMediaState(false)} onError={() => onMediaState(false, true)} />
            ) : (
                <img key={`${vibe.id}:${attempt}`} src={vibe.mediaUrl} alt="" draggable={false} className="h-full w-full object-contain"
                    onLoad={() => onMediaState(false)} onError={() => onMediaState(false, true)} />
            )}
            <div className="absolute right-4 top-1/2 z-20 flex -translate-y-1/2 flex-col gap-2">
                <button type="button" className={buttonClass} aria-label={t('messages.previous_media')} disabled={!canGoBack} onClick={() => onStep(-1)}>
                    <ChevronUp aria-hidden="true" />
                </button>
                <button type="button" className={buttonClass} aria-label={t('messages.next_media')} disabled={!canGoForward} onClick={() => onStep(1)}>
                    <ChevronDown aria-hidden="true" />
                </button>
            </div>
        </div>
    );
}
