import { PostImage } from '@/features/media/PostMedia';
import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import PostGalleryBackdrop from './PostGalleryBackdrop';

export interface PostGalleryImage {
  id: string;
  src: string;
  previewSrc: string | null;
  restricted?: boolean;
}

function GalleryPhoto({ image, label }: { image: PostGalleryImage; label: string }) {
  const { t } = useTranslation('common');
  const [status, setStatus] = useState<'loading' | 'loaded' | 'failed'>('loading');
  const [previewFailed, setPreviewFailed] = useState(false);
  const preview = image.previewSrc !== image.src && !previewFailed ? image.previewSrc : null;

  return (
    <div className="cv-post-gallery-stage" aria-busy={status === 'loading'}>
      {preview && status !== 'loaded' && (
        <PostImage restricted={image.restricted} onFailure={() => setPreviewFailed(true)} src={preview} alt={status === 'failed' ? label : ''} decoding="async" draggable={false}
          onError={() => setPreviewFailed(true)} />
      )}
      {status !== 'failed' && (
        <PostImage restricted={image.restricted} onFailure={() => setStatus('failed')} src={image.src} alt={label} decoding="async" fetchPriority="high" draggable={false}
          data-loading={preview && status === 'loading' ? true : undefined}
          onLoad={() => setStatus('loaded')} onError={() => setStatus('failed')} />
      )}
      {!preview && status !== 'loaded' && (
        <span className="cv-post-gallery-status" role="status">
          {t(status === 'failed' ? 'messages.media_load_error' : 'emoticons.loading')}
        </span>
      )}
    </div>
  );
}

export default function PostGallery({ images, initialIndex, onClose }: {
  images: PostGalleryImage[];
  initialIndex: number;
  onClose: () => void;
}) {
  const { t } = useTranslation('common');
  const [index, setIndex] = useState(initialIndex);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const count = images.length;
  const activeIndex = index < count ? index : 0;
  const image = images[activeIndex];
  const navigate = (step: number) => setIndex(current => ((current < count ? current : 0) + step + count) % count);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const overflow = document.body.style.overflow;
    dialog.showModal();
    document.body.style.overflow = 'hidden';
    return () => {
      dialog.close();
      document.body.style.overflow = overflow;
    };
  }, []);

  if (!image) return null;
  const label = `${t('messages.photo')} ${activeIndex + 1} / ${count}`;

  return createPortal(
    <dialog ref={dialogRef} className="cv-post-gallery" aria-label={t('messages.photo')}
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => { event.stopPropagation(); if (event.target === event.currentTarget) onClose(); }}
      onKeyDown={event => {
        if (count < 2 || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
        event.preventDefault();
        event.stopPropagation();
        navigate(event.key === 'ArrowLeft' ? -1 : 1);
      }}
      onTouchStart={event => {
        const point = event.touches.length === 1 && count > 1 ? event.touches[0] : undefined;
        touch.current = point ? { x: point.clientX, y: point.clientY } : null;
      }}
      onTouchCancel={() => { touch.current = null; }}
      onTouchEnd={event => {
        const start = touch.current;
        touch.current = null;
        const end = event.changedTouches[0];
        if (!start || !end || event.touches.length > 0) return;
        const x = start.x - end.clientX;
        const y = start.y - end.clientY;
        if (Math.abs(x) > 50 && Math.abs(x) > Math.abs(y)) navigate(x > 0 ? 1 : -1);
      }}>
      <PostGalleryBackdrop />
      <div className="cv-post-gallery-toolbar">
        <button type="button" className="cv-post-gallery-button cv-post-gallery-close cv-modal-close" aria-label={t('app.close')} onClick={onClose}>
          <X aria-hidden="true" />
        </button>
        {count > 1 && <output className="cv-post-gallery-counter"><bdi>{activeIndex + 1} / {count}</bdi></output>}
      </div>
      <GalleryPhoto key={image.src + image.id} image={image} label={label} />
      {count > 1 && (
        <>
          <button type="button" className="cv-post-gallery-button cv-post-gallery-prev" aria-label={t('messages.previous_media')} onClick={() => navigate(-1)}>
            <ChevronLeft aria-hidden="true" />
          </button>
          <button type="button" className="cv-post-gallery-button cv-post-gallery-next" aria-label={t('messages.next_media')} onClick={() => navigate(1)}>
            <ChevronRight aria-hidden="true" />
          </button>
        </>
      )}
    </dialog>, document.body,
  );
}
