// Imported by the generated service worker: shows the server's reminders, and opens Keiko on that
// account's review when one is tapped.
self.addEventListener('push', (event) => {
  const push = event.data?.json()
  if (!push) return
  event.waitUntil(
    self.registration.showNotification(push.title, {
      body: push.body,
      // A newer reminder of the same kind and account replaces the one still showing.
      tag: `${push.userId}:${push.kind}`,
      icon: new URL('icon.svg', self.registration.scope).href,
      data: { userId: push.userId },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL(
    `?reminder=${encodeURIComponent(event.notification.data.userId)}`,
    self.registration.scope,
  ).href
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const open = windows[0]
      if (!open) return self.clients.openWindow(url)
      return open.focus().then(() => open.navigate(url))
    }),
  )
})
