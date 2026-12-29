import { currentCredential } from '@/services/browserSession'
import { useEffect, useRef, useState, type ImgHTMLAttributes } from 'react';
import { serviceURL } from '@/appSettings';

/** Chat-owned images require the same bearer authorization as message media. */
export default function ChatAvatarImage({ src, protectedMedia = false, ...props }: ImgHTMLAttributes<HTMLImageElement> & { protectedMedia?: boolean }) {
  const [loaded, setLoaded] = useState<{ source: string; url: string } | null>(null);
  const [nearViewport, setNearViewport] = useState(false);
  const placeholderRef = useRef<HTMLSpanElement>(null);
  // Account credentials may only be sent to this application's configured API origins.
  const isApiImage = !!(protectedMedia && src && serviceURL.some(base => {
    try { const address = new URL(src, location.origin); return address.pathname.startsWith('/static/uploads/') && new URL(base).origin === address.origin; } catch { return false; }
  }));
  // Native lazy loading only covers the <img>, which has no URL until the authenticated fetch finishes.
  const deferFetch = isApiImage && props.loading === 'lazy' && typeof IntersectionObserver !== 'undefined' && !nearViewport;

  useEffect(() => {
    if (!deferFetch || !placeholderRef.current) return;
    const observer = new IntersectionObserver(entries => {
      if (entries[0]?.isIntersecting) {
        observer.disconnect();
        setNearViewport(true);
      }
    }, { rootMargin: '160px 0px' });
    observer.observe(placeholderRef.current);
    return () => observer.disconnect();
  }, [deferFetch]);

  useEffect(() => {
    if (!isApiImage || !src || deferFetch) return;
    const address = new URL(src, location.origin);
    const controller = new AbortController(); let objectUrl: string | undefined;
    const token = currentCredential().token;
    const authorization = token ? /^Bearer /i.test(token) ? token : `Bearer ${token}` : '';
    void fetch(address.href, { headers: authorization ? { Authorization: authorization } : {}, signal: controller.signal, cache: 'no-store' }).then(async response => {
      if (!response.ok || !response.headers.get('content-type')?.startsWith('image/')) throw new Error('Image unavailable');
      const blob = await response.blob();
      if (controller.signal.aborted) return;
      objectUrl = URL.createObjectURL(blob); setLoaded({ source: src, url: objectUrl });
    }).catch(() => { /* The peer's initials remain visible underneath. */ });
    return () => { controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [src, isApiImage, deferFetch]);
  if (deferFetch) return <span ref={placeholderRef} className="pointer-events-none absolute inset-0" aria-hidden="true" />;
  const resolved = isApiImage ? loaded?.source === src ? loaded.url : undefined : src;
  return resolved ? <img {...props} src={resolved} /> : null;
}
