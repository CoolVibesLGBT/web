import type { ImgHTMLAttributes, VideoHTMLAttributes, ReactNode } from 'react'
import { useMediaSource } from '@/features/media/useMediaSource'
import VoiceMessagePlayer from './VoiceMessagePlayer'

export function ChatMediaImage({ src, unavailable, ...props }: ImgHTMLAttributes<HTMLImageElement> & { unavailable?: ReactNode }) {
  const source = useMediaSource(src)
  if (source.failed) return <>{unavailable}</>
  return source.url ? <img {...props} src={source.url} /> : null
}

export function ChatMediaVideo({ src, poster, unavailable, ...props }: VideoHTMLAttributes<HTMLVideoElement> & { unavailable?: ReactNode }) {
  const source = useMediaSource(src)
  const preview = useMediaSource(poster)
  if (source.failed) return <>{unavailable}</>
  return source.url ? <video {...props} src={source.url} poster={preview.url} /> : null
}

export function ChatMediaAudio({ src, selecting, meta }: { src?: string; selecting: boolean; meta?: ReactNode }) {
  const source = useMediaSource(src, true)
  return <VoiceMessagePlayer key={source.url ?? src} url={source.url} blob={source.blob} variant="bubble" unavailable={!src || source.failed} selecting={selecting} meta={meta} />
}
