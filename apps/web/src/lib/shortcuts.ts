import { CommandError, type CommandId } from '@keiko/commands'
import { isApple, physicalKeys } from '@keiko/ui-web/components/shortcut'
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import { useQuery } from './read'
import { useDevice } from './deviceContext'
import { reportFailure } from './errors'
import { useT } from './language'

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
function loadLayout() {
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

export function useShortcuts(scope = 'global'): ReadonlyMap<string, string> {
  const commands = useQuery('command.list', {})
  return useMemo(
    () =>
      new Map(
        (commands ?? []).filter((c) => c.keys && c.keysScope === scope).map((c) => [c.keys!, c.id]),
      ),
    [commands, scope],
  )
}

export function useCommandKeys(id: CommandId): string | undefined {
  const commands = useQuery('command.list', {}, [], true)
  return commands?.find((command) => command.id === id)?.keys
}

function pressedKeys(event: KeyboardEvent): string | null {
  if (event.defaultPrevented || event.isComposing) return null
  const pressed = keysOf(event)
  if (!pressed) return null
  // Right to left, ← is "next" (`physicalKeys`).
  const keys = physicalKeys(pressed, document.documentElement.dir === 'rtl' ? 'rtl' : 'ltr')
  if (typing(event) && (!/^(Mod|Ctrl|Alt)\+/.test(keys) || editing(keys))) return null
  return keys
}

// Radix marks its open dialogs and menus with data-state.
const OPEN_OVERLAY = ['dialog', 'alertdialog', 'menu']
  .map((role) => `[role="${role}"][data-state="open"]`)
  .join(', ')

// Global commands a screen on view runs itself, with what a key alone can't give (Review's Undo
// takes back only the session's steps).
const claimed = new Map<string, number>()

export function useScreenKeys(
  scope: string,
  handlers: Partial<Record<CommandId, () => void>>,
  extra: Readonly<Record<string, () => void>> = {},
  /** Set when the screen is itself in a dialog: that dialog doesn't block its keys. */
  container?: RefObject<HTMLElement | null>,
) {
  const bindings = useShortcuts(scope)
  const globals = useShortcuts()
  const latest = useRef({ handlers, extra })
  latest.current = { handlers, extra }
  const ids = Object.keys(handlers).filter((id) => [...globals.values()].includes(id))
  const claims = ids.join(' ')
  useEffect(() => {
    const own = claims ? claims.split(' ') : []
    for (const id of own) claimed.set(id, (claimed.get(id) ?? 0) + 1)
    return () => {
      for (const id of own) {
        const left = (claimed.get(id) ?? 1) - 1
        if (left > 0) claimed.set(id, left)
        else claimed.delete(id)
      }
    }
  }, [claims])
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const keys = pressedKeys(event)
      if (!keys) return
      // A dialog or menu over the screen takes the keys: Space or a digit never acts behind it.
      const own = container?.current
      for (const overlay of document.querySelectorAll(OPEN_OVERLAY)) {
        if (!own || !overlay.contains(own)) return
      }
      // A focused button or link does its own thing with Space and Enter.
      const target = event.target as HTMLElement | null
      if ((keys === 'Space' || keys === 'Enter') && target?.closest('button, a, [role="menuitem"]'))
        return
      const id = (bindings.get(keys) ?? globals.get(keys)) as CommandId | undefined
      const run = (id && latest.current.handlers[id]) ?? latest.current.extra[keys]
      if (!run || event.repeat) return
      event.preventDefault()
      run()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [bindings, globals, container])
}

export function useKeyboard() {
  const t = useT()
  const { bus } = useDevice()
  const bindings = useShortcuts()
  useEffect(() => {
    // The layout can change while the app is open.
    loadLayout()
    window.addEventListener('focus', loadLayout)
    return () => window.removeEventListener('focus', loadLayout)
  }, [])
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const keys = pressedKeys(event)
      if (!keys) return
      const id = bindings.get(keys)
      if (!id || claimed.has(id)) return
      event.preventDefault()
      const run = bus.execute as (id: CommandId, params: undefined, o: object) => Promise<unknown>
      run(id as CommandId, undefined, { actor: 'shortcut' }).catch((error: unknown) => {
        // Nothing to do there (going back from the first screen): the key does nothing.
        if (error instanceof CommandError && error.code === 'unavailable') return
        reportFailure(t, error)
      })
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [bus, bindings, t])
}
