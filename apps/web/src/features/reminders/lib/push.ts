export type PushSupport = 'ready' | 'needsPermission' | 'denied' | 'needsHomeScreen' | 'unsupported'

// iPadOS reports itself as a Mac, with touch.
const appleMobile = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)

const installed = () =>
  matchMedia('(display-mode: standalone)').matches ||
  (navigator as { standalone?: boolean }).standalone === true

/** Apple's browsers push only to a web app added to the Home Screen. */
export function pushSupport(): PushSupport {
  if (appleMobile() && !installed()) return 'needsHomeScreen'
  if (
    !('serviceWorker' in navigator) ||
    !('PushManager' in window) ||
    !('Notification' in window)
  ) {
    return 'unsupported'
  }
  if (Notification.permission === 'granted') return 'ready'
  return Notification.permission === 'denied' ? 'denied' : 'needsPermission'
}

/** Asks only from the user's click: call it before anything is awaited. */
export function askPermission(): Promise<NotificationPermission> {
  if (!('Notification' in window)) return Promise.resolve('denied')
  return Notification.requestPermission()
}

const bytesOf = (base64url: string) =>
  Uint8Array.from(atob(base64url.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))

/** The browser's subscription, made if there's none; null when it can't push. */
export async function pushSubscription(publicKey: string) {
  if (pushSupport() !== 'ready') return null
  // No service worker in development: `ready` would never settle.
  if (import.meta.env.DEV) return null
  const { pushManager } = await navigator.serviceWorker.ready
  const subscription =
    (await pushManager.getSubscription()) ??
    (await pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: bytesOf(publicKey),
    }))
  const { endpoint, keys } = subscription.toJSON()
  if (!endpoint || !keys?.['p256dh'] || !keys['auth']) return null
  return { endpoint, keys: { p256dh: keys['p256dh'], auth: keys['auth'] } }
}
