import webpush from 'web-push'

export interface ReminderPush {
  kind: 'daily' | 'streak'
  userId: string
  title: string
  body: string
}

interface PushSubscription {
  endpoint: string
  keys: { p256dh: string; auth: string }
}

export interface PushSender {
  publicKey: string
  /** 'gone': the push service no longer takes the subscription (unknown, or made with older keys). */
  send(subscription: PushSubscription, push: ReminderPush): Promise<'sent' | 'gone'>
}

export function webPushSender(keys: {
  publicKey: string
  privateKey: string
  subject: string
}): PushSender {
  const vapidDetails = keys
  return {
    publicKey: keys.publicKey,
    async send(subscription, push) {
      try {
        // A reminder is worth nothing the next day.
        await webpush.sendNotification(subscription, JSON.stringify(push), {
          vapidDetails,
          TTL: 60 * 60,
        })
        return 'sent'
      } catch (error) {
        if (error instanceof webpush.WebPushError && [403, 404, 410].includes(error.statusCode)) {
          return 'gone'
        }
        throw error
      }
    },
  }
}
