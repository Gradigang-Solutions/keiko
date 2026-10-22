import { CommandError, type CommandId } from '@keiko/commands'
import { useEffect } from 'react'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { loadLayout, pressedKeys } from '@/shared/lib/keyNames'
import { claimed } from '@/shared/hooks/keys/useScreenKeys'
import { useShortcuts } from '@/shared/hooks/keys/useShortcuts'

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
