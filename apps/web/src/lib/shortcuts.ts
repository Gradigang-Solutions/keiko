import { CommandError, type CommandId } from '@keiko/commands'
import { isApple, physicalKeys } from '@keiko/ui-web/components/shortcut'
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import { useQuery } from './read'
import { useDevice } from './deviceContext'

/** Keys with no character of their own, by their `KeyboardEvent.code`. */
const named: Record<string, string> = { Space: 'Space' }
/** Punctuation shortcuts use, as `KeyboardEvent.code` places it on a US layout. */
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

/** What the user's layout types on each key, unmodified (Chromium browsers tell it). */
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

/**
 * The key pressed, as shortcuts name it. Punctuation a shortcut uses, and letters, are what the
 * user's layout types (AZERTY's Z is Z, its `,` is `,`), so hints and keys agree; on a layout
 * without Latin letters (Russian, Arabic) a letter is the key's place, as browsers do for Ctrl+C
 * there. Digits are by place, since some layouts (AZERTY) need Shift to type them.
 */
function keyName(event: KeyboardEvent): string {
  const { code, key } = event
  // Option on Apple platforms types another character (Ω, ≤) or a dead key: the layout's own
  // character for that key instead, where the browser tells it, else the key's place.
  const typed = isApple && event.altKey ? (layout?.get(code) ?? '') : key
  // Digits first: on some layouts the digit keys type punctuation unshifted (AZERTY's 6 is -).
  if (code.startsWith('Digit')) return code.slice(5)
  if (bound.has(typed)) return typed
  if (/^[a-z]$/i.test(typed)) return typed.toUpperCase()
  if (code.startsWith('Key')) return code.slice(3)
  return named[code] ?? punctuation[code] ?? (key.length === 1 ? key.toUpperCase() : key)
}

/** A key press as `command.list` writes shortcuts (`Mod+Shift+Z`). */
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

/**
 * Keys a text field handles itself: undo and redo of the typing, selection, the clipboard, and
 * moving or deleting by word or line. In a field they're the field's, never a shortcut's
 * (`app.undo` would otherwise undo the last saved change, not the typo).
 */
function editing(keys: string) {
  return (
    /^Mod\+(Shift\+)?[ZYACXV]$/.test(keys) ||
    /(^|\+)(Arrow\w+|Backspace|Delete|Home|End|PageUp|PageDown)$/.test(keys)
  )
}

/** Typing in a field: plain keys are the field's, only modifier combinations are shortcuts. */
function typing(event: KeyboardEvent) {
  const target = event.target as HTMLElement | null
  if (!target) return false
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
}

/**
 * The shortcuts in effect (defaults, with the user's own over them) in a scope (the global ones
 * by default), by keys. Read again when the user changes one.
 */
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

/**
 * A command's shortcut in effect (its default, or the user's own over it), for a hint to show;
 * undefined when it has none, or before it's read.
 */
export function useCommandKeys(id: CommandId): string | undefined {
  const commands = useQuery('command.list', {}, [], true)
  return commands?.find((command) => command.id === id)?.keys
}

/**
 * The key pressed, as bindings name it, unless a field the user types in takes it (plain keys,
 * and editing keys with modifiers); null otherwise.
 */
function pressedKeys(event: KeyboardEvent): string | null {
  if (event.defaultPrevented || event.isComposing) return null
  const pressed = keysOf(event)
  if (!pressed) return null
  // The binding the key means on screen: right to left, ← is "next" (`physicalKeys`).
  const keys = physicalKeys(pressed, document.documentElement.dir === 'rtl' ? 'rtl' : 'ltr')
  if (typing(event) && (!/^(Mod|Ctrl|Alt)\+/.test(keys) || editing(keys))) return null
  return keys
}

/** A dialog or menu open over the screen (shadcn's, on Radix: they mark their state). */
const OPEN_OVERLAY = ['dialog', 'alertdialog', 'menu']
  .map((role) => `[role="${role}"][data-state="open"]`)
  .join(', ')

/**
 * Global commands a screen on view runs itself, with what a key alone can't give (Review's Undo
 * takes back only the session's steps): the global keyboard leaves their keys to it.
 */
const claimed = new Map<string, number>()

/**
 * A screen's own shortcuts (a scope's bindings, the user's included), run by the screen: their
 * commands take params a key alone can't give (Space on Home starts a review of all decks).
 * A handler for a global command claims its key while the screen is on view. `extra` are keys no
 * command binds (the grade keys, 1 to 4).
 */
export function useScreenKeys(
  scope: string,
  handlers: Partial<Record<CommandId, () => void>>,
  extra: Readonly<Record<string, () => void>> = {},
  /** Where the keys' screen is, when it's itself in a dialog (a form): that dialog doesn't block. */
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
      // A dialog or menu over the screen takes the keys: Space, Esc or a digit there never acts
      // on what's behind it.
      const own = container?.current
      for (const overlay of document.querySelectorAll(OPEN_OVERLAY)) {
        if (!own || !overlay.contains(own)) return
      }
      // A button or link in focus does its own thing with Space and Enter.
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

/** Runs the command bound to each key press, as the `shortcut` actor. */
export function useKeyboard() {
  const { bus } = useDevice()
  const bindings = useShortcuts()
  useEffect(() => {
    // The layout can change while the app is open: read it again when the window comes back.
    loadLayout()
    window.addEventListener('focus', loadLayout)
    return () => window.removeEventListener('focus', loadLayout)
  }, [])
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const keys = pressedKeys(event)
      if (!keys) return
      const id = bindings.get(keys)
      // A screen on view runs it itself (`useScreenKeys`).
      if (!id || claimed.has(id)) return
      event.preventDefault()
      const run = bus.execute as (id: CommandId, params: undefined, o: object) => Promise<unknown>
      run(id as CommandId, undefined, { actor: 'shortcut' }).catch((error: unknown) => {
        // Nothing to do there (going back from the first screen): the key does nothing.
        if (error instanceof CommandError && error.code === 'unavailable') return
        console.error(error)
      })
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [bus, bindings])
}
