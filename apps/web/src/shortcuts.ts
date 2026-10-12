import { CommandError, type CommandId } from '@keiko/commands'
import { isApple, physicalKeys } from '@keiko/ui-web/components/shortcut'
import { useEffect, useState } from 'react'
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
 * The shortcuts in effect (defaults, with the user's own over them): the global ones, by keys.
 * Read again when the user changes one.
 */
export function useShortcuts(): ReadonlyMap<string, string> {
  const { bus, store } = useDevice()
  const [bindings, setBindings] = useState<ReadonlyMap<string, string>>(new Map())
  useEffect(() => {
    let live = true
    const load = async () => {
      const commands = await bus.query('command.list', {})
      const global = commands.filter((c) => c.keys && c.keysScope === 'global')
      if (live) setBindings(new Map(global.map((c) => [c.keys!, c.id])))
    }
    load().catch((error: unknown) => console.error(error))
    const stop = store.subscribe((change) => {
      if (change.reset || change.tables.has('shortcuts')) load().catch(console.error)
    })
    return () => {
      live = false
      stop()
    }
  }, [bus, store])
  return bindings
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
      if (event.defaultPrevented || event.isComposing) return
      const pressed = keysOf(event)
      if (!pressed) return
      // The binding the key means on screen: right to left, ← is "next" (`physicalKeys`).
      const keys = physicalKeys(pressed, document.documentElement.dir === 'rtl' ? 'rtl' : 'ltr')
      if (typing(event) && (!/^(Mod|Ctrl|Alt)\+/.test(keys) || editing(keys))) return
      const id = bindings.get(keys)
      if (!id) return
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
