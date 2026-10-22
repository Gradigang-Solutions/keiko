import type { ProviderId, Reasoning } from '@keiko/ai'
import type { MessageKey } from '@keiko/i18n'
import { useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { useQuery } from '@/lib/read/useQuery'
import { useSettingValue } from '@/lib/read/useSettingValue'

/** Each provider's own names for the levels (the API values are the same). */
const levelNames: Record<ProviderId, Record<Reasoning, MessageKey>> = {
  anthropic: {
    low: 'ask.level.low',
    medium: 'ask.level.medium',
    high: 'ask.level.high',
    xhigh: 'ask.level.extra',
    max: 'ask.level.max',
  },
  openai: {
    low: 'ask.level.light',
    medium: 'ask.level.medium',
    high: 'ask.level.high',
    xhigh: 'ask.level.extraHigh',
    max: 'ask.level.max',
  },
}

/** The chat's models, the chosen one and its effort levels, and setting them. */
export function useModelEffort() {
  const t = useT()
  const run = useRun()
  const listed = useQuery('ai.model.list', undefined)
  const chosen = useSettingValue('ai.model')
  const effort = useSettingValue('ai.effort')?.chat ?? 'medium'
  const models = listed?.models ?? []
  const current =
    models.find((model) => model.id === chosen?.chat) ??
    models.find((model) => model.id === listed?.used.chat)
  const names = levelNames[current?.provider ?? 'anthropic']
  // A choice the model doesn't take answers at medium (as the chat sends it).
  const levels = current?.efforts ?? []
  const shown: Reasoning = levels.includes(effort) ? effort : 'medium'
  return {
    models,
    current,
    levels,
    shown,
    levelName: (level: Reasoning) => t(names[level]),
    setModel: (model: string) =>
      run('settings.ai.model.set', { value: { feature: 'chat', model } }),
    setEffort: (value: Reasoning) =>
      run('settings.ai.effort.set', { value: { feature: 'chat', effort: value } }),
  }
}

export const modelTrigger =
  'flex h-7 shrink-0 items-center gap-1 rounded-md px-1.5 text-ui whitespace-nowrap text-ink-3 hover:bg-pane hover:text-ink-1 data-[state=open]:bg-pane'

export type ModelEffortState = ReturnType<typeof useModelEffort>
