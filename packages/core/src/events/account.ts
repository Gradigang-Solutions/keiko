import { z } from 'zod'
import { defineEvent } from './define.ts'

/**
 * Device-only events about who uses this device (`entity.id` is `device`). They live in the
 * device's local store and never sync.
 */

/** Signed in to an account; its library is this device's from now on (`server.md` §3.4). */
export const AccountSignedIn = defineEvent({
  type: 'AccountSignedIn',
  entity: 'account',
  schema: z.object({
    userId: z.string().min(1),
    name: z.string(),
    email: z.string().nullable(),
    image: z.string().nullable(),
  }),
})

/** Signed out: the library stays on the device, still tied to its account. */
export const AccountSignedOut = defineEvent({
  type: 'AccountSignedOut',
  entity: 'account',
  schema: z.object({}),
})

/** Chose to use the device without an account (onboarding O1). */
export const OfflineChosen = defineEvent({
  type: 'OfflineChosen',
  entity: 'account',
  schema: z.object({}),
})
