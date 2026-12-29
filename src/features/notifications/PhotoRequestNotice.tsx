import { useEffect, useState } from 'react'
import { Lock, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '@/contexts/AuthContext'
import { useSocket } from '@/contexts/SocketContext'
import { useLocation, useNavigate } from '@/router'
import { incomingPhotoChange, photoRequestsRoute } from './photoRequests'

export default function PhotoRequestNotice() {
  const { socket } = useSocket()
  const { user } = useAuth()
  const { t } = useTranslation('common')
  const navigate = useNavigate()
  const { pathname, search } = useLocation()
  const [request, setRequest] = useState<string | null>(null)
  const owner = user?.public_id ?? user?.id
  const muted = user?.mute_push_notifications
  useEffect(() => {
    if (muted || pathname + search === photoRequestsRoute) setRequest(null)
  }, [muted, pathname, search])

  useEffect(() => {
    if (!socket || !owner || muted) return
    const changed = (raw: unknown) => {
      const change = incomingPhotoChange(raw, owner)
      if (!change) return
      if (change.pending) setRequest(change.request)
      else setRequest(previous => previous === change.request ? null : previous)
    }
    socket.on('private_photo_changed', changed)
    return () => { socket.off('private_photo_changed', changed) }
  }, [socket, owner, muted])

  if (!request || muted) return null
  return <div className="cv-photo-request-notice" role="status">
    <button type="button" className="cv-list-hover" onClick={() => {
      setRequest(null)
      navigate(photoRequestsRoute)
    }}>
      <Lock aria-hidden="true" className="h-5 w-5 shrink-0" />
      {t('notifications.photo_request')}
    </button>
    <button type="button" className="cv-icon-button" aria-label={t('app.close')} onClick={() => setRequest(null)}>
      <X aria-hidden="true" />
    </button>
  </div>
}
