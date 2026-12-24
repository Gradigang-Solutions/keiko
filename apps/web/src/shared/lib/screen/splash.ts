// The splash's styles are index.html's, so every copy looks the same, and its logo moves with
// the clock, so one copy replacing another carries on where it was.

const KEY = 'keiko:splash'
/** As index.html's animation. */
const TURN_MS = 1600

interface Remembered {
  paper?: string
  system?: string | null
  dark?: boolean
  theme?: string
  text?: string
  logo?: Record<string, string>
}

export const splashDelay = () => `-${Date.now() % TURN_MS}ms`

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
  const logo = document.createElement('div')
  logo.className = 'keiko-splash-logo'
  logo.style.animationDelay = splashDelay()
  for (let card = 0; card < 3; card++) logo.append(document.createElement('i'))
  const text = document.createElement('p')
  text.className = 'keiko-splash-text'
  text.textContent = rememberedText()
  splash.append(logo, text)
  document.body.append(splash)
  location.reload()
}
