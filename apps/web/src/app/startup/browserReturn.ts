import { finishBrowserSignIn, type BrowserSignIn } from '@/shared/lib/native/browserSignIn'
import { shell, type Shell } from '@/shared/lib/native/shell'
import { holdWork, whileSaving } from '@/shared/lib/screen/openWork'
import { reloadIntoSplash } from '@/shared/lib/screen/splash'

const PROMPT_MS = 4_000
const RETRY_MS = 3_000
const CODE_MS = 60_000

type Outcome = Exclude<BrowserSignIn, 'ignored'>

interface Exchange {
  link: string
  until: number
  late: boolean
}

let started = false
let late = false
let current: Exchange | null = null
let untold: Outcome | null = null
let tell: ((outcome: Outcome) => void) | null = null

export const signInIsLate = () => late

export function onBrowserReturn(listener: (outcome: Outcome) => void): () => void {
  tell = listener
  if (untold) listener(untold)
  untold = null
  return () => {
    if (tell === listener) tell = null
  }
}

function report(outcome: Outcome) {
  if (tell) tell(outcome)
  else untold = outcome
}

function markLate(exchange: Exchange | null) {
  late = true
  if (exchange) exchange.late = true
}

async function finish(exchange: Exchange, again = false): Promise<void> {
  const outcome = await whileSaving(finishBrowserSignIn(exchange.link))
  if (outcome === 'ignored') return
  if (outcome === 'signedIn') {
    if (exchange.late) report(outcome)
    else if (started) reloadIntoSplash()
    return
  }
  if (outcome === 'refused' || !again) report(outcome)
  if (outcome === 'unreachable' && Date.now() + RETRY_MS < exchange.until) {
    markLate(exchange)
    const release = holdWork()
    setTimeout(() => void finish(exchange, true).catch(console.error).finally(release), RETRY_MS)
  }
}

async function takeLink(app: Shell): Promise<void> {
  try {
    const { link } = await app.takeSignInLink()
    if (!link || link === current?.link) return
    const exchange = { link, until: Date.now() + CODE_MS, late: false }
    current = exchange
    const slow = setTimeout(() => markLate(exchange), PROMPT_MS)
    await finish(exchange).finally(() => clearTimeout(slow))
  } catch (error) {
    console.error(error)
  }
}

export async function finishBrowserReturn(): Promise<void> {
  const app = shell()
  if (!app) return
  app.addListener('signInLink', () => void takeLink(app))
  const waited = new Promise<void>((resolve) =>
    setTimeout(() => {
      if (!started) markLate(current)
      resolve()
    }, PROMPT_MS),
  )
  await Promise.race([takeLink(app), waited])
  started = true
}
