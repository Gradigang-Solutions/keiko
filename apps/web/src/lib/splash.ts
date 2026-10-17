/**
 * The splash while the app starts (index.html draws it first, from what's remembered here; the
 * app draws the same while the library opens): the page's colour and a spinner, with "Opening
 * Keiko". Its styles are index.html's, so every copy looks the same, and its spinner turns with
 * the clock, so one copy replacing another carries on where it was.
 */

const KEY = 'keiko:splash'
/** One turn of the spinner, as index.html's animation. */
const TURN_MS = 800

interface Remembered {
  paper?: string
  dark?: boolean
  /** The theme the app was on. */
  theme?: string
  text?: string
}

/** Where the spinner is in its turn now, as an animation delay. */
export const spinnerDelay = () => `-${Date.now() % TURN_MS}ms`

/** Remembers the page's colour or the splash's words, for the next start's first frame. */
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

/** The theme the app was last on; null when it's not known. */
export function rememberedTheme(): string | null {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? 'null') as Remembered | null)?.theme ?? null
  } catch {
    return null
  }
}

/** The words the splash last showed (the language the app was in). */
function rememberedText(): string {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? 'null') as Remembered | null)?.text ?? ''
  } catch {
    return ''
  }
}

/**
 * Reloads the app into another library (a switch, a new or removed library): the splash covers
 * the app at once, so the reload goes from it to the next page's, which looks the same.
 */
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
