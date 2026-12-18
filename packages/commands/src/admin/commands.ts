import type { AdminService } from '@keiko/data'
import { z } from 'zod'
import { defineCommand, defineQuery } from '../define.ts'
import { CommandError } from '../errors.ts'
import type { Services } from '../services.ts'

async function admin<T>(services: Services, call: (admin: AdminService) => Promise<T>) {
  if (!services.admin) throw new CommandError('failed', 'Sign in to an account first')
  try {
    return await call(services.admin)
  } catch (error) {
    if (error instanceof Error && error.name === 'AccountError') {
      const reason = (error as { reason?: unknown }).reason
      throw new CommandError(reason === 'notFound' ? 'notFound' : 'failed', error.message)
    }
    throw error
  }
}

const accountRef = z.string().min(1).max(200)

const adminAccessGet = defineQuery({
  id: 'admin.access.get',
  title: 'Whether this account is a server admin',
  ai: 'never',
  run: (_params, ctx) => admin(ctx.services, (a) => a.access()),
})

const adminOverviewGet = defineQuery({
  id: 'admin.overview.get',
  title: 'Server overview',
  ai: 'never',
  run: (_params, ctx) => admin(ctx.services, (a) => a.overview()),
})

const adminAccountList = defineQuery({
  id: 'admin.account.list',
  title: 'Server accounts',
  schema: z.object({ search: z.string().max(200).optional() }).optional(),
  ai: 'never',
  run: (params, ctx) => admin(ctx.services, (a) => a.listAccounts(params?.search?.trim() || null)),
})

const adminAccountGet = defineQuery({
  id: 'admin.account.get',
  title: 'Server account',
  schema: z.object({ userId: accountRef }),
  ai: 'never',
  run: ({ userId }, ctx) => admin(ctx.services, (a) => a.getAccount(userId)),
})

const adminRegistrationGet = defineQuery({
  id: 'admin.registration.get',
  title: 'Registration',
  ai: 'never',
  run: (_params, ctx) => admin(ctx.services, (a) => a.registration()),
})

const adminAccountSignOut = defineCommand({
  id: 'admin.account.signOut',
  title: 'Sign an account out everywhere',
  schema: z.object({ userId: accountRef }),
  writes: false,
  confirm: true,
  ai: 'never',
  execute: ({ userId }, ctx) => admin(ctx.services, (a) => a.signOutAccount(userId)),
})

const adminAccountRoleSet = defineCommand({
  id: 'admin.account.role.set',
  title: 'Set an account’s role',
  schema: z.object({ userId: accountRef, admin: z.boolean() }),
  writes: false,
  confirm: true,
  ai: 'never',
  execute: ({ userId, admin: isAdmin }, ctx) =>
    admin(ctx.services, (a) => a.setRole(userId, isAdmin)),
})

const adminAccountDelete = defineCommand({
  id: 'admin.account.delete',
  title: 'Delete an account',
  schema: z.object({ userId: accountRef }),
  writes: false,
  confirm: true,
  ai: 'never',
  execute: ({ userId }, ctx) => admin(ctx.services, (a) => a.deleteAccount(userId)),
})

const adminRegistrationModeSet = defineCommand({
  id: 'admin.registration.mode.set',
  title: 'Set who can create an account',
  schema: z.object({ mode: z.enum(['open', 'invite', 'closed']) }),
  writes: false,
  ai: 'never',
  execute: ({ mode }, ctx) => admin(ctx.services, (a) => a.setRegistration(mode)),
})

const adminInviteCreate = defineCommand({
  id: 'admin.invite.create',
  title: 'Create an invite link',
  schema: z.object({
    id: z.uuid().optional(),
    label: z.string().trim().min(1).max(100),
    maxUses: z.number().int().min(1).max(10_000),
    expiresAt: z.number().int().positive().nullable(),
  }),
  writes: false,
  ai: 'never',
  execute: ({ id, ...invite }, ctx) =>
    admin(ctx.services, (a) => a.createInvite({ id: id ?? ctx.ids.next(), ...invite })),
})

const adminStorageGet = defineQuery({
  id: 'admin.storage.get',
  title: 'Storage limits',
  ai: 'never',
  run: (_params, ctx) => admin(ctx.services, (a) => a.storage()),
})

const bytes = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER)

const adminAccountQuotaSet = defineCommand({
  id: 'admin.account.quota.set',
  title: 'Set an account’s storage limit',
  schema: z.object({
    userId: accountRef,
    quota: z.union([z.literal('default'), z.literal('unlimited'), bytes]),
  }),
  writes: false,
  ai: 'never',
  execute: ({ userId, quota }, ctx) => admin(ctx.services, (a) => a.setQuota(userId, quota)),
})

const adminStorageQuotaSet = defineCommand({
  id: 'admin.storage.quota.set',
  title: 'Set the storage limit per account',
  schema: z.object({ quota: bytes.nullable() }),
  writes: false,
  ai: 'never',
  execute: ({ quota }, ctx) => admin(ctx.services, (a) => a.setStorage({ quota })),
})

const adminStorageSharedFilesSet = defineCommand({
  id: 'admin.storage.sharedFiles.set',
  title: 'Set how shared files count',
  schema: z.object({ sharedFiles: z.enum(['full', 'split']) }),
  writes: false,
  ai: 'never',
  execute: ({ sharedFiles }, ctx) => admin(ctx.services, (a) => a.setStorage({ sharedFiles })),
})

const signUpMethod = z.enum(['google', 'github', 'discord', 'passkey'])

const adminRegistrationMethodsSet = defineCommand({
  id: 'admin.registration.methods.set',
  title: 'Set the ways to create an account',
  schema: z.object({ methods: z.array(signUpMethod).max(4) }),
  writes: false,
  ai: 'never',
  execute: ({ methods }, ctx) =>
    admin(ctx.services, (a) => a.setRules({ methods: [...new Set(methods)] })),
})

const adminRegistrationDomainsSet = defineCommand({
  id: 'admin.registration.domains.set',
  title: 'Set the email domains that can create an account',
  schema: z.object({
    domains: z
      .array(
        z
          .string()
          .trim()
          .toLowerCase()
          .regex(/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/),
      )
      .max(100),
  }),
  writes: false,
  ai: 'never',
  execute: ({ domains }, ctx) =>
    admin(ctx.services, (a) => a.setRules({ domains: [...new Set(domains)] })),
})

const adminRegistrationAccountCapSet = defineCommand({
  id: 'admin.registration.accountCap.set',
  title: 'Set the most accounts the server takes',
  schema: z.object({ accountCap: z.number().int().min(1).max(1_000_000).nullable() }),
  writes: false,
  ai: 'never',
  execute: ({ accountCap }, ctx) => admin(ctx.services, (a) => a.setRules({ accountCap })),
})

const adminInviteDelete = defineCommand({
  id: 'admin.invite.delete',
  title: 'Delete an invite link',
  schema: z.object({ id: z.string().min(1).max(100) }),
  writes: false,
  ai: 'never',
  execute: ({ id }, ctx) => admin(ctx.services, (a) => a.deleteInvite(id)),
})

export const commands = [
  adminAccountSignOut,
  adminAccountRoleSet,
  adminAccountDelete,
  adminRegistrationModeSet,
  adminInviteCreate,
  adminInviteDelete,
  adminAccountQuotaSet,
  adminStorageQuotaSet,
  adminStorageSharedFilesSet,
  adminRegistrationMethodsSet,
  adminRegistrationDomainsSet,
  adminRegistrationAccountCapSet,
] as const

export const queries = [
  adminAccessGet,
  adminOverviewGet,
  adminAccountList,
  adminAccountGet,
  adminRegistrationGet,
  adminStorageGet,
] as const
