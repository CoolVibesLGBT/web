// Push only. Authenticated responses and personal media must stay out of caches.
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()))

self.addEventListener('activate', event => {
  event.waitUntil(Promise.all([
    self.clients.claim(),
    caches.keys().then(keys => Promise.all(
      keys.filter(key => key.startsWith('coolvibes-cache-')).map(key => caches.delete(key))
    )),
  ]))
})

self.addEventListener('push', event => {
  let payload
  try {
    payload = event.data?.json()
  } catch {
    // Show the app name if an older sender supplied a non-JSON payload.
  }
  const title = typeof payload?.title === 'string' && payload.title.trim() ? payload.title : 'CoolVibes'
  event.waitUntil(self.registration.showNotification(title, {
    body: typeof payload?.body === 'string' ? payload.body : '',
    icon: '/images/brand/dott-v3/icon-128.png',
  }))
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  const inbox = new URL('/notifications', self.location.origin).href
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(windows => {
    const existing = windows.find(client => client.url === inbox)
    return existing ? existing.focus() : self.clients.openWindow(inbox)
  }))
})
