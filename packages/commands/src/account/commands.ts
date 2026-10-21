import { isFileHash, type AccountRow, type ReadTables } from '@keiko/core'
import { z } from 'zod'
import {
  defineCommand,
  defineQuery,
  type AccountService,
  type CommandContext,
  type Services,
} from '../define.ts'
import { CommandError } from '../errors.ts'

/** Runs a call to the account on the server, turning its refusals into command errors. */
async function account<T>(services: Services, call: (account: AccountService) => Promise<T>) {
  if (!services.account) throw new CommandError('failed', 'Sign in to an account first')
  try {
    return await call(services.account)
  } catch (error) {
    if (error instanceof Error && error.name === 'AccountError') {
      const fresh = (error as { reason?: unknown }).reason === 'freshSignIn'
      throw new CommandError(fresh ? 'freshSignInRequired' : 'failed', error.message)
    }
    throw error
  }
}

export const accountDelete = defineCommand({
  id: 'account.delete',
  title: 'Delete account',
  // Nothing is written here: the server deletes the account and all it holds (server.md §3.5).
  writes: false,
  confirm: true,
  ai: 'never',
  long: true,
  execute: (_params, ctx) => account(ctx.services, (a) => a.deleteAccount()),
})

export const deviceRemove = defineCommand({
  id: 'device.remove',
  title: 'Remove device',
  schema: z.object({ deviceId: z.string().min(1).max(100) }),
  // The server revokes the device's session; nothing is written here (server.md §3.3).
  writes: false,
  confirm: true,
  ai: 'never',
  execute: ({ deviceId }, ctx) => account(ctx.services, (a) => a.removeDevice(deviceId)),
})

export const connectionRemove = defineCommand({
  id: 'connection.remove',
  title: 'Disconnect app',
  schema: z.object({ clientId: z.string().min(1).max(2000) }),
  // The server drops the app's consent and tokens; nothing is written here (server.md §3.3).
  writes: false,
  confirm: true,
  ai: 'never',
  execute: ({ clientId }, ctx) => account(ctx.services, (a) => a.removeConnection(clientId)),
})

const signedIn = z.object({
  userId: z.string().min(1).max(200),
  name: z.string().max(200),
  email: z.string().max(320).nullable(),
  image: z.string().max(2000).nullable(),
})

/**
 * The name a passkey-only account starts with, until the user gives one (onboarding asks, and may
 * be skipped): such an account, with no email either, has nothing of the person to show.
 */
export const UNNAMED_ACCOUNT = 'Keiko'

/**
 * A passkey-only account's email on the server is a placeholder no sign-in can match (server.md
 * §3.1): `<userId>@passkey.invalid`.
 */
export const passkeyEmail = (userId: string) => `${userId}@passkey.invalid`

/** The account's email as the app shows it: null for a passkey-only account's placeholder. */
export const realEmail = (email: string): string | null =>
  email.endsWith('@passkey.invalid') ? null : email

/** Whether an account has neither a name of its own nor an email to call it by. */
export const isUnnamed = (account: { name: string; email: string | null }) =>
  account.email === null && account.name === UNNAMED_ACCOUNT

const anotherLibrary = () =>
  new CommandError('failed', 'This is another account’s library.', [], {
    reason: 'anotherLibrary',
  })

/** Who uses this device, as recorded (a device that never signed in has no row yet). */
const accountOf = async (ctx: { store: ReadTables }) => ctx.store.get('account', 'device')

const noAccount: AccountRow = {
  id: 'device',
  userId: null,
  name: null,
  email: null,
  image: null,
  libraryUserId: null,
  offline: false,
}

/** Records who uses this device: signed in to an account, its library this device's from now on. */
async function recordSignIn(ctx: CommandContext, next: z.infer<typeof signedIn>) {
  const row = (await accountOf(ctx)) ?? noAccount
  await ctx.store.put('account', {
    ...row,
    ...next,
    libraryUserId: row.libraryUserId ?? next.userId,
  })
}

export const accountSignIn = defineCommand({
  id: 'account.signIn',
  title: 'Sign in',
  // The account the interface's sign-in (a provider's page, a passkey) ended with: this library
  // records it, and is that account's from now on (server.md §3.4). The interface opens each
  // account's own library first; another account here is refused, as a safety net.
  schema: z.object({ account: signedIn }),
  writes: true,
  undo: false,
  ai: 'never',
  // Another account's library: this session can't sync it, so it ends (on the server, before
  // the transaction).
  async prepare({ account: next }, ctx) {
    const row = await accountOf(ctx)
    if (row?.libraryUserId && row.libraryUserId !== next.userId) {
      await ctx.services.auth?.signOut(next.userId)
      throw anotherLibrary()
    }
  },
  async execute({ account: next }, ctx) {
    const row = await accountOf(ctx)
    if (row?.libraryUserId && row.libraryUserId !== next.userId) throw anotherLibrary()
    const same =
      row?.userId === next.userId &&
      row.name === next.name &&
      row.email === next.email &&
      row.image === next.image
    if (!same) await recordSignIn(ctx, next)
    return { userId: next.userId }
  },
})

export const accountProfileUpdate = defineCommand({
  id: 'account.profile.update',
  title: 'Edit profile',
  // The account's name and picture are the server's (the account switcher and other devices
  // show them, at their next start): changed there, then recorded here. A picture is a file
  // on this device (its hash), uploaded to the user's files; null removes it.
  schema: z
    .object({
      name: z.string().trim().min(1).max(100).optional(),
      image: z.string().refine(isFileHash, 'Expected a file hash').nullable().optional(),
    })
    .refine((p) => p.name !== undefined || p.image !== undefined, 'Nothing to change'),
  writes: true,
  undo: false,
  ai: 'never',
  long: true,
  // Changed on the server first (before the transaction), then recorded here.
  async prepare({ name, image }, ctx) {
    const row = await accountOf(ctx)
    if (!row?.userId) throw new CommandError('failed', 'Sign in to an account first')
    const url =
      image === undefined
        ? row.image
        : image === null
          ? null
          : await account(ctx.services, (a) => a.pictureUrl(row.userId!, image))
    const next = { name: name ?? row.name ?? '', image: url }
    if (next.name === row.name && next.image === row.image) return null
    await account(ctx.services, (a) =>
      a.updateProfile({
        ...(name !== undefined && name !== row.name ? { name } : {}),
        ...(url !== row.image ? { image: url } : {}),
      }),
    )
    return next
  },
  async execute(_params, ctx, next) {
    const row = await accountOf(ctx)
    if (!next || !row?.userId) return
    await recordSignIn(ctx, {
      userId: row.userId,
      name: next.name,
      email: row.email,
      image: next.image,
    })
  },
})

export const accountUseOffline = defineCommand({
  id: 'account.useOffline',
  title: 'Use without an account',
  writes: true,
  undo: false,
  ai: 'never',
  async execute(_params, ctx) {
    const row = (await accountOf(ctx)) ?? noAccount
    if (!row.offline) await ctx.store.put('account', { ...row, offline: true })
  },
})

export const accountSignOut = defineCommand({
  id: 'account.signOut',
  title: 'Sign out',
  // The library stays on the device, still this account's, and other accounts stay signed in
  // (server.md §3.4).
  writes: true,
  undo: false,
  confirm: true,
  ai: 'never',
  // The server's session ends first (before the transaction); offline, it outlives this, and
  // the device no longer uses it.
  async prepare(_params, ctx) {
    const userId = (await accountOf(ctx))?.userId
    if (userId) await ctx.services.auth?.signOut(userId).catch(() => undefined)
  },
  async execute(_params, ctx) {
    const row = await accountOf(ctx)
    if (!row?.userId) return
    // The library stays tied to its account (`libraryUserId`).
    await ctx.store.put('account', { ...row, userId: null, name: null, email: null, image: null })
  },
})

export const deviceRegister = defineCommand({
  id: 'device.register',
  title: 'Register this device',
  schema: z.object({
    deviceId: z.string().min(1).max(100),
    name: z.string().min(1).max(100),
    platform: z.string().min(1).max(50),
  }),
  // The signed-in session becomes this device on the server (server.md §3.3); nothing is
  // written here, and registering again changes nothing.
  writes: false,
  ai: 'never',
  long: true,
  execute: (device, ctx) => account(ctx.services, (a) => a.registerDevice(device)),
})

/** Whose library this is, as recorded; null before anyone signed in or chose to go offline. */
export const accountGet = defineQuery({
  id: 'account.get',
  // The AI and MCP clients read whose library this is ("which account am I connected to?").
  title: 'This library’s account',
  ai: 'run',
  run: async (_params, ctx) => (await ctx.store.get('account', 'device')) ?? null,
})

export const connectionList = defineQuery({
  id: 'connection.list',
  title: 'Connected apps',
  ai: 'never',
  run: (_params, ctx) => account(ctx.services, (a) => a.listConnections()),
})

export const deviceList = defineQuery({
  id: 'device.list',
  title: 'Devices',
  ai: 'never',
  run: (_params, ctx) => account(ctx.services, (a) => a.listDevices()),
})
