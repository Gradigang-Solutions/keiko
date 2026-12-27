import type { CommandListItem, SettingsSection } from '@keiko/commands'
import type { JsonValue } from '@keiko/core'
import { themes, type ThemeId } from '@keiko/tokens'
import { useCallback, useRef, useState } from 'react'
import { useUiAction } from '@/shared/hooks/device/useUiAction'
import { useAskAi } from '@/features/ai'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useCommandTitle } from '@/shared/hooks/i18n/useCommandTitle'
import { useT } from '@/shared/hooks/i18n/useT'
import { setPreview } from '@/shared/hooks/screen/usePreview'
import { useQuery } from '@/shared/hooks/read/useQuery'
import { useSettingOptions } from '@/shared/hooks/useSettingOptions'
import { useView } from '@/shared/hooks/screen/useView'
import { useScrollActive } from '@/shared/hooks/useScrollActive'
import type { Picker } from '../../lib/rankRows'
import { usePaletteRows } from '../usePaletteRows'
import { usePickTargets } from '../usePickTargets'
import { useSettingPreview } from '../useSettingPreview'
import { choicesOf, isPercent, settingKey, themeKeys } from '../../lib/values'
import { usePaletteActions, type PaletteCore } from './usePaletteActions'
import { usePaletteKeys } from './usePaletteKeys'
import { useShortcutRecording } from './useShortcutRecording'

const settingsPages: ReadonlySet<string> = new Set<SettingsSection>([
  'general',
  'review',
  'ai',
  'appearance',
  'sync',
  'connectedApps',
])

export function usePalette() {
  const t = useT()
  const askAi = useAskAi()
  const valueLabel = useValueLabel()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [active, setActive] = useState(0)
  const [options, setOptions] = useState<CommandListItem | null>(null)
  const [typing, setTyping] = useState<CommandListItem | null>(null)
  const [picking, setPicking] = useState<PaletteCore['picking']>(null)
  const [recording, setRecording] = useState<CommandListItem | null>(null)
  const recent = useView('palette.recent')
  const commands = useQuery('command.list', open ? { meta: true } : null)
  const list = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)

  const commandTitle = useCommandTitle()
  const titleOf = useCallback(
    (item: CommandListItem, picker?: Picker) =>
      picker?.title ? t(picker.title) : commandTitle(item.id, item.title),
    [t, commandTitle],
  )
  const locationOf = useCallback(
    (item: CommandListItem) => {
      const section = item.setting?.section
      if (!section) return null
      return settingsPages.has(section)
        ? `${t('screen.settings')} › ${t(`settings.${section as SettingsSection}`)}`
        : t('screen.settings')
    },
    [t],
  )
  const close = () => {
    setPreview(null)
    setRecording(null)
    setOpen(false)
  }

  const rows = usePaletteRows(commands, text, recent, titleOf, locationOf)
  const picks = usePickTargets(open, picking?.picker, text)
  const choices = choicesOf(options, text, valueLabel)
  const count = options ? choices.length : picking ? picks.length : typing ? 0 : rows.length
  useScrollActive(list, active)
  const { previewing, peeking } = useSettingPreview(open, options, choices, active, text)

  useUiAction('palette.open', () => {
    setText('')
    setActive(0)
    setOptions(null)
    setTyping(null)
    setPicking(null)
    setRecording(null)
    setOpen(true)
  })
  const ask = () => {
    const asked = text.trim()
    if (!askAi || !asked || options || picking || typing) return
    close()
    askAi.ask(asked)
  }

  const core: PaletteCore = {
    open,
    setOpen,
    text,
    setText,
    setActive,
    options,
    setOptions,
    typing,
    setTyping,
    picking,
    setPicking,
    recording,
    setRecording,
    recent,
    input,
    valueLabel,
    close,
  }
  const actions = usePaletteActions(core)
  useShortcutRecording(recording, open, { commands, titleOf, back: actions.back, close })
  const shown = { active, count, rows, picks, choices, ask }
  const { onInputKey, rtl } = usePaletteKeys(core, actions, shown)

  return {
    ...core,
    ...actions,
    active,
    rows,
    picks,
    choices,
    count,
    previewing,
    peeking,
    rtl,
    canAsk: !!askAi,
    list,
    titleOf,
    locationOf,
    ask,
    onInputKey,
  }
}

export type PaletteState = ReturnType<typeof usePalette>

function useValueLabel() {
  const t = useT()
  const format = useFormat()
  const options: Partial<Record<string, readonly { value: string; label: string }[]>> =
    useSettingOptions()
  return (item: CommandListItem, value: JsonValue | undefined): string => {
    const key = settingKey(item) ?? ''
    if (value === undefined || value === null) return ''
    if (typeof value === 'boolean') return value ? t('palette.on') : t('palette.off')
    const option = options[key]?.find((o) => o.value === value)
    if (option) return option.label
    if (key === 'appearance.theme' && value === 'system') return t('settings.theme.system')
    if (themeKeys.has(key) && typeof value === 'string' && value in themes) {
      return themes[value as ThemeId].name
    }
    if (isPercent(item) && typeof value === 'number') return format.percent(value)
    if (Array.isArray(value)) return value.join(' ')
    if (typeof value === 'object') return ''
    return String(value)
  }
}
