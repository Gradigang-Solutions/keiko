import type { CommandListItem } from '@keiko/commands'
import type { JsonValue } from '@keiko/core'
import { useEffect, useState } from 'react'
import { useUiAction } from '@/lib/device/uiActions'
import { useRun } from '@/lib/device/errors'
import { setPreview } from '@/lib/settings/preview'
import { settingKey } from './values'

/**
 * Previews the highlighted appearance option, and while one is previewed, holding Shift peeks
 * at the screen behind the palette.
 */
export function useSettingPreview(
  open: boolean,
  options: CommandListItem | null,
  choices: readonly JsonValue[],
  active: number,
  text: string,
) {
  const run = useRun()
  useEffect(() => {
    const key = options ? settingKey(options) : null
    if (!key?.startsWith('appearance.')) return
    const value = choices[active]
    if (value === undefined) run('ui.settingPreview.clear')
    else run('ui.settingPreview.set', { key, value })
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the option highlighted
  }, [options, active, text])
  useUiAction('settingPreview.set', ({ key, value }) => setPreview({ key, value }))
  useUiAction('settingPreview.clear', () => setPreview(null))

  const previewing = !!options && !!settingKey(options)?.startsWith('appearance.')
  const [peeking, setPeeking] = useState(false)
  useEffect(() => {
    setPeeking(false)
    if (!open || !previewing) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Shift') setPeeking(true)
      else if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') setPeeking(false)
    }
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === 'Shift') setPeeking(false)
    }
    const stop = () => setPeeking(false)
    window.addEventListener('keydown', onKeyDown, { capture: true })
    window.addEventListener('keyup', onKeyUp, { capture: true })
    window.addEventListener('blur', stop)
    return () => {
      window.removeEventListener('keydown', onKeyDown, { capture: true })
      window.removeEventListener('keyup', onKeyUp, { capture: true })
      window.removeEventListener('blur', stop)
    }
  }, [open, previewing])
  return { previewing, peeking }
}
