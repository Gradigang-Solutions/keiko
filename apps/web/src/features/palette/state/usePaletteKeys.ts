import type { JsonValue } from '@keiko/core'
import { useDirection } from '@keiko/ui-web/components/direction'
import type { KeyboardEvent } from 'react'
import { launcherKey } from '@/components/launcher/launcherKeys'
import type { Row } from '../commands/rankRows'
import { settingKey } from '../values/values'
import type { PaletteCore, usePaletteActions } from './usePaletteActions'

/**
 * The input's keys: the launcher's arrows, Enter and Mod+Enter, then the forward arrow to open a
 * row's options and the backward arrow or Backspace on empty text to go back.
 */
export function usePaletteKeys(
  core: PaletteCore,
  actions: ReturnType<typeof usePaletteActions>,
  shown: {
    active: number
    count: number
    rows: Row[]
    picks: { id: string }[]
    choices: readonly JsonValue[]
    ask: () => void
  },
) {
  const rtl = useDirection() === 'rtl'
  const forward = rtl ? 'ArrowLeft' : 'ArrowRight'
  const backward = rtl ? 'ArrowRight' : 'ArrowLeft'
  const { options, typing, picking, text } = core
  const { active } = shown
  const openActive = () => {
    if (options) actions.apply(shown.choices[active])
    else if (typing) actions.applyTyped()
    else if (picking) actions.pick(shown.picks[active])
    else actions.choose(shown.rows[active])
  }
  const onInputKey = (event: KeyboardEvent<HTMLInputElement>) => {
    const keys = { count: shown.count, setActive: core.setActive, open: openActive, ask: shown.ask }
    if (launcherKey(event, keys)) return
    if (event.key === forward && !options && !typing && !picking && text === '') {
      const row = shown.rows[active]
      if (row && (row.picker || row.shortcut || settingKey(row.item))) {
        event.preventDefault()
        actions.choose(row)
      }
    } else if (
      (event.key === backward || event.key === 'Backspace') &&
      (options || picking || typing) &&
      text === ''
    ) {
      event.preventDefault()
      actions.back()
    }
  }
  return { onInputKey, rtl }
}
