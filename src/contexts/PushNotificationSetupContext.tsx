import { currentCredential } from '@/services/browserSession'
import { useEffect, useState } from 'react'
import { browserPermission, permissionChanged } from '@/services/browserNotifications'
import { urlBase64ToUint8Array } from '@/helpers/helpers'
import { canUsePushNotifications, resolvePublicAssetUrl } from '@/platform/runtime'
import { api } from '@/services/api'
import { useAuth } from './AuthContext'

export function PushNotificationSetupContext() {
  const { isAuthenticated, token, user } = useAuth()
  const accountId = user?.public_id ?? user?.id

  const muted = user?.mute_push_notifications === true
  const [permission, setPermission] = useState(browserPermission)
  useEffect(() => {
    const refresh = () => setPermission(browserPermission())
    window.addEventListener('focus', refresh)
    window.addEventListener(permissionChanged, refresh)
    return () => {
      window.removeEventListener('focus', refresh)
      window.removeEventListener(permissionChanged, refresh)
    }
  }, [])

  useEffect(() => {
    if (muted || permission !== 'granted' || !isAuthenticated || !accountId || !canUsePushNotifications() ||
      !('Notification' in window) || Notification.permission !== 'granted') return

    let stopped = false
    let pending = false
    let timer: number | undefined
    const visible = new Set<Notification>()
    const active = () => !stopped && Notification.permission === 'granted' &&
      currentCredential().token === token

    const poll = async () => {
      if (!active() || pending || !navigator.onLine) return
      pending = true
      try {
        const page = await api.claimBrowserNotification()
        const item = page.notifications?.[0]
        if (!active() || !item || item.is_read) return
        const notice = new Notification(item.title || item.payload?.title || 'CoolVibes', {
          body: item.payload?.body || item.message || '',
          icon: resolvePublicAssetUrl('/images/brand/dott-v3/icon-128.png'),
          tag: item.id
        })
        visible.add(notice)
        notice.onclose = () => { visible.delete(notice) }
        notice.onclick = () => {
          notice.close()
          if (!active()) return
          window.focus()
          window.location.assign('/notifications')
        }
      } catch {
        // Offline, unsupported constructor or a permission change. The inbox
        // remains available and an item is only marked read inside the app.
      } finally {
        pending = false
      }
    }

    const setup = async () => {
      if ('serviceWorker' in navigator && 'PushManager' in window) {
        try {
          await navigator.serviceWorker.register(resolvePublicAssetUrl('/service-worker.js'))
          const registration = await navigator.serviceWorker.ready
          if (!active()) return
          let subscription = await registration.pushManager.getSubscription()
          if (!subscription) {
            const { key } = await api.handleGetVapidKey()
            if (!active()) return
            subscription = await registration.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: urlBase64ToUint8Array(key)
            })
          }
          if (!active()) return
          await api.handleSetVapidSubscriptions({ subscriptions: JSON.stringify(subscription.toJSON()) })
          return
        } catch {
          // Older browsers and unavailable push providers can poll instead.
        }
      }
      if (active()) {
        void poll()
        timer = window.setInterval(poll, 15_000)
      }
    }

    void setup()
    return () => {
      stopped = true
      if (timer !== undefined) window.clearInterval(timer)
      for (const notification of visible) notification.close()
      visible.clear()
    }
  }, [accountId, isAuthenticated, token, muted, permission])

  return null
}
