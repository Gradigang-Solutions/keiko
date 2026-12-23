import type { SignedInAccount } from '@keiko/commands'
import {
  asNewSignIn,
  client,
  LIMIT_MS,
  post,
  SignInError,
  unwrap,
} from '@/shared/lib/account/auth/authClient'
import { heldInvite } from '@/shared/lib/account/auth/invite'
import { currentAccountWithin } from '@/shared/lib/account/auth/sessions'
import {
  beginSignIn,
  heldSessions,
  noteSignIn,
  signInSettled,
} from '@/shared/lib/account/auth/startSignIn'

export interface NewAccount {
  account: SignedInAccount
  recoveryKey: string | null
}

const makePasskey = async (context: string) =>
  unwrap(
    await asNewSignIn(() =>
      client.passkey.addPasskey({ context, createSession: true, name: 'Keiko' }),
    ),
  )

// The key is made before the account is recorded: a recovery used the old one up, and recording
// can be refused.
async function accountMade(): Promise<NewAccount> {
  const account = await currentAccountWithin(LIMIT_MS)
  if (!account) throw new SignInError('The passkey was saved, but the sign-in didn’t finish')
  return { account, recoveryKey: await newRecoveryKey() }
}

async function registerApart(context: string): Promise<NewAccount | null> {
  return (await makePasskey(context)) === null ? null : accountMade()
}

async function registerWithGrant(context: string): Promise<NewAccount | null> {
  await beginSignIn()
  noteSignIn(await heldSessions())
  let added
  try {
    added = await makePasskey(context)
  } catch (error) {
    signInSettled()
    throw error
  }
  if (added === null) {
    signInSettled()
    return null
  }
  // The account exists from here: if reading it fails, the note lets the next start record it.
  return accountMade()
}

async function signUpGrant(): Promise<string> {
  const invite = heldInvite()
  const { context } = await post<{ context: string }>(
    '/account/passkey-signup',
    invite ? { invite } : {},
  )
  return context
}

async function recoveryGrant(recoveryKey: string): Promise<string> {
  const { context } = await post<{ context: string }>('/account/recover', { recoveryKey })
  return context
}

export const signUpWithPasskey = async () => registerWithGrant(await signUpGrant())

export const recover = async (recoveryKey: string) =>
  registerWithGrant(await recoveryGrant(recoveryKey))

export const signUpApart = async () => registerApart(await signUpGrant())

export const recoverApart = async (recoveryKey: string) =>
  registerApart(await recoveryGrant(recoveryKey))

export function replaceRecoveryKey(): Promise<string> {
  return post<{ recoveryKey: string }>('/account/recovery-key').then((answer) => answer.recoveryKey)
}

async function newRecoveryKey(): Promise<string | null> {
  return post<{ recoveryKey: string }>('/account/recovery-key')
    .then((answer) => answer.recoveryKey)
    .catch(() => null)
}
