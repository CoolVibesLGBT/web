import { useState, type ImgHTMLAttributes } from 'react'
import { avatarFallback, avatarSources, type AvatarUser } from '@/helpers/helpers'

type Props = Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'onError'> & {
  user?: AvatarUser | null
  variant?: string
}

export default function AvatarImage({ user, variant, alt = '', ...props }: Props) {
  const sources = avatarSources(user, variant)
  // Virtualized rows may acquire another user or a refreshed signed URL.
  const key = sources.join('\n')
  const [failed, setFailed] = useState({ key, count: 0 })
  const index = failed.key === key ? failed.count : 0
  const src = sources[index]
  return <img {...props} alt={alt} src={src ?? avatarFallback(user)}
    onError={src ? () => setFailed({ key, count: index + 1 }) : undefined} />
}
