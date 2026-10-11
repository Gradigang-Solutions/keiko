import { z } from 'zod'
import { defineCommand, type AccountService, type Services } from '../define.ts'
import { CommandError } from '../errors.ts'

/** Runs a call to the account on the server, turning its refusals into command errors. */
async function account<T>(services: Services, call: (account: AccountService) => Promise<T>) {
  if (!services.account) throw new CommandError('failed', 'Sign in to an account first')
  try {
    return await call(services.account)
  } catch (error) {
    if (error instanceof Error && error.name === 'AccountError')
      throw new CommandError('failed', error.message)
    throw error
  }
}

export const accountDelete = defineCommand({
  id: 'account.delete',
  title: 'Delete account',
  // Nothing is written here: the server deletes the account and all it holds (server.md §3.5).
  flags: ['S', 'H', 'D', 'A'],
  writes: 'none',
  execute: (_params, ctx) => account(ctx.services, (a) => a.deleteAccount()),
})

export const deviceRemove = defineCommand({
  id: 'device.remove',
  title: 'Remove device',
  schema: z.object({ deviceId: z.string().min(1).max(100) }),
  // The server revokes the device's session; nothing is written here (server.md §3.3).
  flags: ['S', 'H', 'D'],
  writes: 'none',
  execute: ({ deviceId }, ctx) => account(ctx.services, (a) => a.removeDevice(deviceId)),
})
