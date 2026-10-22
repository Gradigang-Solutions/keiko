import { CommandError, type CommandListItem } from '@keiko/commands'
import type { JsonValue } from '@keiko/core'
import { toast } from '@keiko/ui-web/components/sonner'
import type { Dispatch, RefObject, SetStateAction } from 'react'
import { useLongChanges } from '@/components/dialogs/longChange/useLongChanges'
import { useStartReview } from '@/features/review'
import { useDevice } from '@/lib/device/DeviceContext'
import { reportFailure, useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { setPreview } from '@/lib/settings/preview'
import { saveView } from '@/lib/screen/views'
import type { Picker, Row } from '../commands/rankRows'
import {
  firstChoice,
  isPercent,
  settingKey,
  typedText,
  typedValue,
  type ValueLabel,
} from '../values/values'

/** The palette's own state, which its actions and keys change. */
export interface PaletteCore {
  open: boolean
  setOpen: (open: boolean) => void
  text: string
  setText: (text: string) => void
  setActive: Dispatch<SetStateAction<number>>
  options: CommandListItem | null
  setOptions: (item: CommandListItem | null) => void
  typing: CommandListItem | null
  setTyping: (item: CommandListItem | null) => void
  picking: { item: CommandListItem; picker: Picker } | null
  setPicking: (picking: { item: CommandListItem; picker: Picker } | null) => void
  recording: CommandListItem | null
  setRecording: (item: CommandListItem | null) => void
  recent: readonly string[]
  input: RefObject<HTMLInputElement | null>
  valueLabel: ValueLabel
  close: () => void
}

/** Choosing a row, applying a value, picking a target, going back, and remembering the command. */
export function usePaletteActions(core: PaletteCore) {
  const t = useT()
  const { bus } = useDevice()
  const run = useRun()
  const long = useLongChanges()
  const startReview = useStartReview()
  const { options, typing, picking, text, valueLabel, close } = core
  const runPicked = (id: string, params: unknown) =>
    (long.run as (id: string, params: unknown, o: { actor: 'palette' }) => Promise<boolean>)(
      id,
      params,
      { actor: 'palette' },
    )
  const remember = (id: string) =>
    saveView('palette.recent', [id, ...core.recent.filter((other) => other !== id)].slice(0, 5))

  // Set with the change, not after it, so the preview never shows another value in between.
  const filterBy = (next: string) => {
    core.setText(next)
    core.setActive(firstChoice(options, next, valueLabel))
  }
  const choose = (row: Row | undefined) => {
    if (!row) return
    const { item } = row
    const key = settingKey(item)
    if (row.shortcut) {
      core.setText('')
      core.setRecording(item)
    } else if (row.picker) {
      core.setText('')
      core.setActive(0)
      core.setPicking({ item, picker: row.picker })
    } else if (key && item.options) {
      core.setText('')
      core.setOptions(item)
      core.setActive(firstChoice(item, '', valueLabel))
    } else if (key) {
      core.setTyping(item)
      core.setText(typedText(isPercent(item), item.value))
    } else {
      remember(item.id)
      close()
      const execute = bus.execute as (
        id: string,
        params: undefined,
        options: { actor: 'palette' },
      ) => Promise<unknown>
      execute(item.id, undefined, { actor: 'palette' }).catch((error: unknown) => {
        if (error instanceof CommandError && error.code === 'unavailable') {
          toast(t('palette.unavailable'))
        } else reportFailure(t, error)
      })
    }
  }
  const apply = (value: JsonValue | undefined) => {
    if (!options || value === undefined) return
    remember(options.id)
    core.setOpen(false)
    // The preview stays until the value is stored, so nothing flashes back.
    runPicked(options.id, { value })
      .catch((error: unknown) => reportFailure(t, error))
      .finally(() => setPreview(null))
  }
  const applyTyped = () => {
    if (!typing || !settingKey(typing)) return
    const value = typedValue(isPercent(typing), typing.value, text)
    if (value === undefined) {
      toast.error(t('palette.invalidValue'))
      return
    }
    runPicked(typing.id, { value })
      .then(() => {
        remember(typing.id)
        close()
      })
      .catch((error: unknown) => {
        if (error instanceof CommandError && error.code === 'invalidParams') {
          toast.error(t('palette.invalidValue'))
        } else reportFailure(t, error)
      })
  }
  const pick = (target: { id: string } | undefined) => {
    if (!picking || !target) return
    const { item, picker } = picking
    close()
    if (item.id === 'review.start') {
      void startReview({ scope: { kind: 'deck', deckId: target.id } })
      return
    }
    const params = { [`${picker.kind}Id`]: target.id }
    runPicked(item.id, params).catch((error: unknown) => reportFailure(t, error))
  }
  const back = () => {
    run('ui.settingPreview.clear')
    core.setTyping(null)
    core.setPicking(null)
    core.setRecording(null)
    core.setOptions(null)
    core.setText('')
    core.setActive(0)
    core.input.current?.focus()
  }
  return { filterBy, choose, apply, applyTyped, pick, back }
}
