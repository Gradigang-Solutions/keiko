import { isFileHash, type AccountRow, type ReadTables } from '@keiko/core'
import { z } from 'zod'
import { defineCommand, defineQuery, type CommandContext } from '../define.ts'
import type { AccountService, Services } from '../services.ts'
import { CommandError } from '../errors.ts'
import { deviceReminders } from './reminders.ts'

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

const accountDelete = defineCommand({
  id: 'account.delete',
  title: 'Delete account',
  writes: false,
  confirm: true,
  ai: 'never',
  long: true,
  execute: (_params, ctx) => account(ctx.services, (a) => a.deleteAccount()),
})

const deviceRemove = defineCommand({
  id: 'device.remove',
  title: 'Remove device',
  schema: z.object({ deviceId: z.string().min(1).max(100) }),
  writes: false,
  confirm: true,
  ai: 'never',
  execute: ({ deviceId }, ctx) => account(ctx.services, (a) => a.removeDevice(deviceId)),
})

const connectionRemove = defineCommand({
  id: 'connection.remove',
  title: 'Disconnect app',
  schema: z.object({ clientId: z.string().min(1).max(2000) }),
  writes: false,
  confirm: true,
  ai: 'never',
  execute: ({ clientId }, ctx) => account(ctx.services, (a) => a.removeConnection(clientId)),
})

const accountSignInMethodRemove = defineCommand({
  id: 'account.signInMethod.remove',
  title: 'Remove sign-in method',
  schema: z.object({ id: z.string().min(1).max(200) }),
  writes: false,
  confirm: true,
  ai: 'never',
  execute: ({ id }, ctx) => account(ctx.services, (a) => a.removeSignInMethod(id)),
})

const accountPasskeyRename = defineCommand({
  id: 'account.passkey.rename',
  title: 'Rename passkey',
  schema: z.object({ id: z.string().min(1).max(200), name: z.string().trim().min(1).max(100) }),
  writes: false,
  ai: 'never',
  execute: ({ id, name }, ctx) => account(ctx.services, (a) => a.renamePasskey(id, name)),
})

const signedIn = z.object({
  userId: z.string().min(1).max(200),
  name: z.string().max(200),
  email: z.string().max(320).nullable(),
  image: z.string().max(2000).nullable(),
})

/** A passkey-only account, with no email either, has nothing of the person to show. */
export const UNNAMED_ACCOUNT = 'Keiko'

/** A placeholder no sign-in can match. */
export const passkeyEmail = (userId: string) => `${userId}@passkey.invalid`

export const realEmail = (email: string): string | null =>
  email.endsWith('@passkey.invalid') ? null : email

export const isUnnamed = (account: { name: string; email: string | null }) =>
  account.email === null && account.name === UNNAMED_ACCOUNT

const anotherLibrary = () =>
  new CommandError('failed', 'This is another account’s library.', [], {
    reason: 'anotherLibrary',
  })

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

async function recordSignIn(ctx: CommandContext, next: z.infer<typeof signedIn>) {
  const row = (await accountOf(ctx)) ?? noAccount
  await ctx.store.put('account', {
    ...row,
    ...next,
    libraryUserId: row.libraryUserId ?? next.userId,
  })
}

const accountSignIn = defineCommand({
  id: 'account.signIn',
  title: 'Sign in',
  // The interface opens each account's own library first; another account here is refused, as a
  // safety net.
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

const accountProfileUpdate = defineCommand({
  id: 'account.profile.update',
  title: 'Edit profile',
  // The name and picture are the server's (other devices show them): changed there, then recorded
  // here.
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

const accountUseOffline = defineCommand({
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

const accountSignOut = defineCommand({
  id: 'account.signOut',
  title: 'Sign out',
  // The library stays on the device, still this account's, and other accounts stay signed in.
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

const deviceRegister = defineCommand({
  id: 'device.register',
  title: 'Register this device',
  schema: z.object({
    deviceId: z.string().min(1).max(100),
    name: z.string().min(1).max(100),
    platform: z.string().min(1).max(50),
  }),
  writes: false,
  ai: 'never',
  long: true,
  background: true,
  execute: (device, ctx) => account(ctx.services, (a) => a.registerDevice(device)),
})

const deviceRemindersSet = defineCommand({
  id: 'device.reminders.set',
  title: 'Set this device’s reminders',
  schema: deviceReminders,
  writes: false,
  ai: 'never',
  long: true,
  background: true,
  execute: (reminders, ctx) => account(ctx.services, (a) => a.setReminders(reminders)),
})

/** The server's public push key; null when it sends no reminders. */
const devicePushKeyGet = defineQuery({
  id: 'device.pushKey.get',
  title: 'Notification key',
  ai: 'never',
  run: (_params, ctx) => account(ctx.services, (a) => a.pushKey()),
})

const accountGet = defineQuery({
  id: 'account.get',
  title: 'This library’s account',
  ai: 'run',
  run: async (_params, ctx) => (await ctx.store.get('account', 'device')) ?? null,
})

const connectionList = defineQuery({
  id: 'connection.list',
  title: 'Connected apps',
  ai: 'never',
  run: (_params, ctx) => account(ctx.services, (a) => a.listConnections()),
})

const accountSignInMethodList = defineQuery({
  id: 'account.signInMethod.list',
  title: 'Sign-in methods',
  ai: 'never',
  run: (_params, ctx) => account(ctx.services, (a) => a.listSignInMethods()),
})

const accountStorageGet = defineQuery({
  id: 'account.storage.get',
  title: 'Your storage and its limit',
  ai: 'never',
  run: (_params, ctx) => account(ctx.services, (a) => a.storage()),
})

const deviceList = defineQuery({
  id: 'device.list',
  title: 'Devices',
  ai: 'never',
  run: (_params, ctx) => account(ctx.services, (a) => a.listDevices()),
})

export const commands = [
  accountProfileUpdate,
  accountSignIn,
  accountUseOffline,
  accountSignOut,
  accountDelete,
  accountSignInMethodRemove,
  accountPasskeyRename,
  deviceRegister,
  deviceRemindersSet,
  deviceRemove,
  connectionRemove,
] as const

export const queries = [
  deviceList,
  devicePushKeyGet,
  connectionList,
  accountGet,
  accountSignInMethodList,
  accountStorageGet,
] as const
