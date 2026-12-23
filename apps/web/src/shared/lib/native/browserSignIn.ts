import { post, SignInError } from '../account/auth/authClient'
import { beginSignIn, heldSessions, noteSignIn, signInSettled } from '../account/auth/startSignIn'
import { shell } from './shell'
import { addressOf, codeIn } from './signInLink'

const VERIFIER = 'keiko:appSignIn'

export type BrowserSignIn = 'signedIn' | 'refused' | 'unreachable' | 'ignored'

const base64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')

async function challengeOf(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  return base64Url(new Uint8Array(digest))
}

function dropVerifier(used: string) {
  if (localStorage.getItem(VERIFIER) === used) localStorage.removeItem(VERIFIER)
}

export async function signInWithBrowser(): Promise<void> {
  const app = shell()
  if (!app) throw new Error('Signing in through the browser needs the app')
  await beginSignIn()
  const { app: name } = await app.info()
  const verifier = base64Url(crypto.getRandomValues(new Uint8Array(32)))
  const request = { challenge: await challengeOf(verifier), app: name }
  localStorage.setItem(VERIFIER, verifier)
  try {
    await app.openBrowser({ url: `${location.origin}${addressOf(request)}` })
  } catch (error) {
    dropVerifier(verifier)
    throw error
  }
}

export async function finishBrowserSignIn(link: string): Promise<BrowserSignIn> {
  const app = shell()
  const verifier = localStorage.getItem(VERIFIER)
  if (!app || !verifier) return 'ignored'
  const { app: name } = await app.info()
  const code = codeIn(link, { challenge: await challengeOf(verifier), app: name })
  if (!code) return 'ignored'
  const before = await heldSessions()
  if (before === 'unknown') return 'unreachable'
  const note = noteSignIn(before)
  const outcome = await redeem(code, verifier)
  if (outcome === 'signedIn') noteSignIn(before)
  else signInSettled(note)
  if (outcome !== 'unreachable') dropVerifier(verifier)
  return outcome
}

async function redeem(code: string, verifier: string): Promise<BrowserSignIn> {
  try {
    const answer = await post<{ ok?: boolean } | null>('/auth/app/redeem', { code, verifier })
    return answer?.ok ? 'signedIn' : 'unreachable'
  } catch (error) {
    const status = error instanceof SignInError ? (error.status ?? 0) : 0
    return status >= 400 && status < 500 && status !== 429 ? 'refused' : 'unreachable'
  }
}
