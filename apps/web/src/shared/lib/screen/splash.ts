// The splash's styles are index.html's, so every copy looks the same, and its spinner turns with
// the clock, so one copy replacing another carries on where it was.

const KEY = 'keiko:splash'
/** As index.html's animation. */
const TURN_MS = 800

interface Remembered {
  paper?: string
  dark?: boolean
  theme?: string
  text?: string
}

export const spinnerDelay = () => `-${Date.now() % TURN_MS}ms`

export function rememberSplash(next: Remembered): void {
  try {
    const last = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Remembered | null
    const merged = { ...last, ...next }
    if (JSON.stringify(merged) !== JSON.stringify(last)) {
      localStorage.setItem(KEY, JSON.stringify(merged))
    }
    if (next.paper) {
      document.documentElement.style.setProperty('--keiko-splash-bg', next.paper)
    }
  } catch {
    // Without storage, the splash follows the system's theme.
  }
}

export function rememberedTheme(): string | null {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? 'null') as Remembered | null)?.theme ?? null
  } catch {
    return null
  }
}

function rememberedText(): string {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? 'null') as Remembered | null)?.text ?? ''
  } catch {
    return ''
  }
}

// The splash covers the app at once, so the reload goes from it to the next page's, which looks the same.
export function reloadIntoSplash(): void {
  const splash = document.createElement('div')
  splash.className = 'keiko-splash'
  splash.setAttribute('role', 'status')
  const spinner = document.createElement('div')
  spinner.className = 'keiko-splash-spinner'
  spinner.style.animationDelay = spinnerDelay()
  const text = document.createElement('p')
  text.className = 'keiko-splash-text'
  text.textContent = rememberedText()
  splash.append(spinner, text)
  document.body.append(splash)
  location.reload()
}
