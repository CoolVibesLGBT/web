import { currentCredential, serverCredential, subscribeToCredential, type Credential } from '@/services/browserSession'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { serviceURL } from '@/appSettings'

function requiresAuthorization(src: string | undefined) {
  if (!src) return false
  try {
    const address = new URL(src, location.origin)
    return address.pathname.startsWith('/static/uploads/') && serviceURL.some(base => new URL(base).origin === address.origin)
  } catch { return false }
}

/** Load protected files without putting credentials in URLs or public requests. */
type MediaSource = { url?: string; failed?: boolean; blob?: Blob }

export function useMediaSource(src: string | undefined, audio = false): MediaSource {
  const credential = useSyncExternalStore(subscribeToCredential, currentCredential, serverCredential)
  const protectedSource = requiresAuthorization(src)
  const localAudio = audio && src?.startsWith('blob:')
  const [result, setResult] = useState<(MediaSource & { source: string; credential: Credential }) | null>(null)
  useEffect(() => {
    if (!src || (!protectedSource && !localAudio)) return
    const controller = new AbortController()
    let objectUrl: string | undefined
    const token = protectedSource ? credential.token : null
    const authorization = token ? /^Bearer /i.test(token) ? token : `Bearer ${token}` : ''
    void fetch(src, { headers: authorization ? { Authorization: authorization } : {}, signal: controller.signal, cache: 'no-store' })
      .then(async response => {
        const contentType = response.headers.get('content-type') || ''
        // Upload servers can label an audio-only file by its container format.
        const allowed = audio ? /^(audio\/|video\/(mp4|webm)\b|application\/(ogg|octet-stream)\b)/i : /^(image|video)\//i
        if (!response.ok || !allowed.test(contentType)) throw new Error('Media unavailable')
        const blob = await response.blob()
        if (controller.signal.aborted) return
        if (protectedSource) objectUrl = URL.createObjectURL(blob)
        setResult({ source: src, credential, url: objectUrl ?? src, blob: audio ? blob : undefined })
      }).catch(() => { if (!controller.signal.aborted) setResult({ source: src, credential, failed: true }) })
    return () => { controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [src, protectedSource, localAudio, audio, credential])
  if (!protectedSource) return { url: src, blob: result?.source === src ? result?.blob : undefined }
  return result && result.credential === credential && result.source === src ? result : {}
}
