import { interfaceLanguages, knownTimeZone } from '@keiko/core'
import { z } from 'zod'

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Expected a time as HH:MM')

/** What the server needs to remind a device: its push subscription, its times, zone and language. */
export const deviceReminders = z.object({
  deviceId: z.string().min(1).max(100),
  /** Null: this device takes no reminders (both off, or it can't push). */
  subscription: z
    .object({
      endpoint: z.string().url().max(2000),
      keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
    })
    .nullable(),
  timeZone: z.string().refine((zone) => knownTimeZone(zone) === zone, 'Expected an IANA time zone'),
  language: z.enum(interfaceLanguages),
  daily: time.nullable(),
  streak: time.nullable(),
})

export type DeviceReminders = z.infer<typeof deviceReminders>
