import { isApple, physicalKeys } from '@keiko/ui-web/components/shortcut'

const named: Record<string, string> = { Space: 'Space' }
const punctuation: Record<string, string> = {
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backslash: '\\',
  BracketLeft: '[',
  BracketRight: ']',
  Minus: '-',
  Equal: '=',
}
const bound = new Set(Object.values(punctuation))

// Only Chromium browsers expose the layout map.
let layout: ReadonlyMap<string, string> | undefined
export function loadLayout() {
  const { keyboard } = navigator as {
    keyboard?: { getLayoutMap(): Promise<ReadonlyMap<string, string>> }
  }
  keyboard
    ?.getLayoutMap()
    .then((map) => {
      layout = map
    })
    .catch(() => {})
}

// Letters and bound punctuation are what the user's layout types (AZERTY's Z is Z), so hints and
// keys agree; on a non-Latin layout a letter is the key's place, as browsers do for Ctrl+C. Digits
// are by place: some layouts (AZERTY) need Shift to type them.
function keyName(event: KeyboardEvent): string {
  const { code, key } = event
  // On Apple platforms Option types another character or a dead key: use the layout's own.
  const typed = isApple && event.altKey ? (layout?.get(code) ?? '') : key
  // Digits first: on some layouts the digit keys type punctuation unshifted (AZERTY's 6 is -).
  if (code.startsWith('Digit')) return code.slice(5)
  if (bound.has(typed)) return typed
  if (/^[a-z]$/i.test(typed)) return typed.toUpperCase()
  if (code.startsWith('Key')) return code.slice(3)
  return named[code] ?? punctuation[code] ?? (key.length === 1 ? key.toUpperCase() : key)
}

export function keysOf(event: KeyboardEvent): string | null {
  const key = keyName(event)
  if (['Meta', 'Control', 'Alt', 'Shift'].includes(key)) return null
  const parts: string[] = []
  if (isApple ? event.metaKey : event.ctrlKey) parts.push('Mod')
  if (isApple && event.ctrlKey) parts.push('Ctrl')
  if (event.altKey) parts.push('Alt')
  if (event.shiftKey) parts.push('Shift')
  return [...parts, key].join('+')
}

// In a field these keys are the field's: `app.undo` would otherwise undo the last saved change, not the typo.
function editing(keys: string) {
  return (
    /^Mod\+(Shift\+)?[ZYACXV]$/.test(keys) ||
    /(^|\+)(Arrow\w+|Backspace|Delete|Home|End|PageUp|PageDown)$/.test(keys)
  )
}

function typing(event: KeyboardEvent) {
  const target = event.target as HTMLElement | null
  if (!target) return false
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
}

export function pressedKeys(event: KeyboardEvent): string | null {
  if (event.defaultPrevented || event.isComposing) return null
  const pressed = keysOf(event)
  if (!pressed) return null
  // Right to left, ← is "next" (`physicalKeys`).
  const keys = physicalKeys(pressed, document.documentElement.dir === 'rtl' ? 'rtl' : 'ltr')
  if (typing(event) && (!/^(Mod|Ctrl|Alt)\+/.test(keys) || editing(keys))) return null
  return keys
}
