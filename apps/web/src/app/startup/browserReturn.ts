import { finishBrowserSignIn, type BrowserSignIn } from '@/shared/lib/native/browserSignIn'
import { shell, type Shell } from '@/shared/lib/native/shell'
import { reloadIntoSplash } from '@/shared/lib/screen/splash'

const START_WAIT_MS = 4_000
const RETRY_MS = 3_000
const CODE_MS = 60_000

type Failure = Extract<BrowserSignIn, 'refused' | 'unreachable'>

let started = false
let taken: string | null = null
let failure: Failure | null = null
let tell: ((failure: Failure) => void) | null = null

export function onBrowserSignInFailure(listener: (failure: Failure) => void): () => void {
  tell = listener
  if (failure) listener(failure)
  failure = null
  return () => {
    if (tell === listener) tell = null
  }
}

function report(next: Failure) {
  if (tell) tell(next)
  else failure = next
}

async function finish(link: string, until: number): Promise<void> {
  const outcome = await finishBrowserSignIn(link)
  if (outcome === 'ignored') return
  if (outcome === 'signedIn') {
    failure = null
    if (started) reloadIntoSplash()
    return
  }
  report(outcome)
  if (outcome === 'unreachable' && Date.now() + RETRY_MS < until) {
    setTimeout(() => void finish(link, until).catch(console.error), RETRY_MS)
  }
}

async function takeLink(app: Shell): Promise<void> {
  try {
    const { link } = await app.takeSignInLink()
    if (!link || link === taken) return
    taken = link
    await finish(link, Date.now() + CODE_MS)
  } catch (error) {
    console.error(error)
  }
}

export async function finishBrowserReturn(): Promise<void> {
  const app = shell()
  if (!app) return
  app.addListener('signInLink', () => void takeLink(app))
  await Promise.race([takeLink(app), new Promise((resolve) => setTimeout(resolve, START_WAIT_MS))])
  started = true
}
