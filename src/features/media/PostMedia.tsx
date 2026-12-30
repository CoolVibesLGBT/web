import { useEffect, type ImgHTMLAttributes, type ComponentProps } from 'react'
import { useTranslation } from 'react-i18next'
import { useMediaSource } from '@/features/media/useMediaSource'
import VideoPlayer from './VideoPlayer'

// Keep native loading and streaming for public URLs. Restricted attachments
// use the same authenticated, non-cacheable upload requests as chat media.
export function PostImage({ restricted, src, onFailure, ...props }: ImgHTMLAttributes<HTMLImageElement> & {
  restricted?: boolean
  onFailure?: () => void
}) {
  const source = useMediaSource(restricted ? src : undefined)
  const { t } = useTranslation('common')
  useEffect(() => {
    if (source.failed) onFailure?.()
  }, [source.failed, onFailure])
  if (source.failed) return onFailure ? null : <span role="status">{t('messages.media_load_error')}</span>
  const url = restricted ? source.url : src
  return url ? <img {...props} src={url} /> : null
}

export function PostVideo({ restricted, src, poster, ...props }: ComponentProps<typeof VideoPlayer> & { restricted: boolean }) {
  const video = useMediaSource(restricted ? src : undefined)
  const preview = useMediaSource(restricted ? poster : undefined)
  const { t } = useTranslation('common')
  if (video.failed) return <span role="status">{t('messages.media_load_error')}</span>
  const url = restricted ? video.url : src
  return url ? <VideoPlayer {...props} src={url} poster={restricted ? preview.url : poster} /> : null
}
