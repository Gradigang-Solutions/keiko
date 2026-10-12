import { CommandError, type CommandId } from '@keiko/commands'
import { isApple } from '@keiko/ui-web/components/shortcut'
import { useEffect, useState } from 'react'
import { useDevice } from './deviceContext'

/** Keys by their `KeyboardEvent.code`, where `key` changes with Shift or the layout. */
const codes: Record<string, string> = {
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backslash: '\\',
  BracketLeft: '[',
  BracketRight: ']',
  Minus: '-',
  Equal: '=',
  Space: 'Space',
}

/** A key press as `command.list` writes shortcuts (`Mod+Shift+Z`). */
export function keysOf(event: KeyboardEvent): string | null {
  const { code } = event
  const key = code.startsWith('Key')
    ? code.slice(3)
    : code.startsWith('Digit')
      ? code.slice(5)
      : (codes[code] ?? (event.key.length === 1 ? event.key.toUpperCase() : event.key))
  if (['Meta', 'Control', 'Alt', 'Shift'].includes(key)) return null
  const parts: string[] = []
  if (isApple ? event.metaKey : event.ctrlKey) parts.push('Mod')
  if (isApple && event.ctrlKey) parts.push('Ctrl')
  if (event.altKey) parts.push('Alt')
  if (event.shiftKey) parts.push('Shift')
  return [...parts, key].join('+')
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
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return
      const keys = keysOf(event)
      if (!keys) return
      if (typing(event) && !/^(Mod|Ctrl|Alt)\+/.test(keys)) return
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
