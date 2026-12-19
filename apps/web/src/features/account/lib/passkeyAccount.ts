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
import { beginSignIn, noteSignIn, signInSettled } from '@/shared/lib/account/auth/startSignIn'

// The key is made before the account is recorded: a recovery used the old one up, and recording
// can be refused.
async function registerWithGrant(
  context: string,
): Promise<{ account: SignedInAccount; recoveryKey: string | null } | null> {
  await beginSignIn()
  await noteSignIn()
  let added
  try {
    added = unwrap(
      await asNewSignIn(() =>
        client.passkey.addPasskey({ context, createSession: true, name: 'Keiko' }),
      ),
    )
  } catch (error) {
    signInSettled()
    throw error
  }
  if (added === null) {
    signInSettled()
    return null
  }
  // The account exists from here: if reading it fails, the note lets the next start record it.
  const account = await currentAccountWithin(LIMIT_MS)
  if (!account) throw new SignInError('The passkey was saved, but the sign-in didn’t finish')
  return { account, recoveryKey: await newRecoveryKey() }
}

export async function signUpWithPasskey() {
  const invite = heldInvite()
  const { context } = await post<{ context: string }>(
    '/account/passkey-signup',
    invite ? { invite } : {},
  )
  return registerWithGrant(context)
}

export async function recover(recoveryKey: string) {
  const { context } = await post<{ context: string }>('/account/recover', { recoveryKey })
  return registerWithGrant(context)
}

export function replaceRecoveryKey(): Promise<string> {
  return post<{ recoveryKey: string }>('/account/recovery-key').then((answer) => answer.recoveryKey)
}

async function newRecoveryKey(): Promise<string | null> {
  return post<{ recoveryKey: string }>('/account/recovery-key')
    .then((answer) => answer.recoveryKey)
    .catch(() => null)
}
