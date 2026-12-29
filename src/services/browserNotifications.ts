import { canUsePushNotifications } from '@/platform/runtime'
import { currentCredential } from './browserSession'

export const permissionChanged = 'cv:notification-permission-changed'

export function browserPermission() {
  if (typeof window === 'undefined' || !canUsePushNotifications() || !('Notification' in window)) return null
  return Notification.permission
}

// Called only by the settings switch, while the browser still has a user gesture.
export async function allowBrowserNotifications() {
  const permission = browserPermission()
  if (permission === 'default') return await Notification.requestPermission() === 'granted'
  return permission === 'granted'
}

// Local protection is also needed when a device signs out offline. Do not
// remove an endpoint the browser has already handed to a new session.
export async function retireBrowserNotifications() {
  if (!('serviceWorker' in navigator) || !canUsePushNotifications()) return
  const registration = await navigator.serviceWorker.getRegistration()
  if (!registration || currentCredential().token) return
  const subscription = await registration.pushManager?.getSubscription()
  if (currentCredential().token) return
  await subscription?.unsubscribe()
  const notices = await registration.getNotifications?.()
  if (!currentCredential().token) notices?.forEach(notice => notice.close())
}
