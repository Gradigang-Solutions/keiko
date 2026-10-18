import { defaultModels, providerNames, type ProviderId, type Reasoning } from '@keiko/ai'
import type { MessageKey } from '@keiko/i18n'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@keiko/ui-web/components/dropdown-menu'
import { ChevronDown } from 'lucide-react'
import { Fragment } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useT } from '@/lib/language'
import { useQuery, useSettingValue } from '@/lib/read'

/** Each provider's own names for the levels both take (the API values are the same). */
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

// Shown in full, the model and the effort both: never cut.
const trigger =
  'flex h-7 shrink-0 items-center gap-1 rounded-md px-1.5 text-[12.5px] whitespace-nowrap text-ink-3 hover:bg-pane hover:text-ink-1 data-[state=open]:bg-pane'

/**
 * The model Ask AI uses on this device and how hard it thinks, in the composer as AI chats have
 * them: one menu, each model with what it's for, effort a submenu with the provider's own levels.
 * The same settings as Settings → AI (`ai.model`, `ai.effort`), Ask AI's own.
 */
/** The provider's default model: what most work needs. */
function Recommended() {
  const t = useT()
  return (
    <span className="rounded-full bg-brand-soft px-1.5 py-px text-[10.5px] font-medium text-brand-text">
      {t('ask.recommended')}
    </span>
  )
}

export function ModelEffort() {
  const t = useT()
  const { bus } = useDevice()
  const listed = useQuery('ai.model.list', undefined)
  const chosen = useSettingValue('ai.model')
  const effort = useSettingValue('ai.effort')?.chat ?? 'medium'
  const models = listed?.models ?? []
  // The chosen model while its provider is connected here, else the one Ask AI falls back to.
  const current =
    models.find((model) => model.id === chosen?.chat) ??
    models.find((model) => model.id === listed?.used.chat)
  const fail = (error: unknown) => reportFailure(t, error)
  const names = levelNames[current?.provider ?? 'anthropic']
  // The levels the model takes; a choice it doesn't take answers at medium (as the chat sends it).
  const levels = current?.efforts ?? []
  const shown: Reasoning = levels.includes(effort) ? effort : 'medium'
  // Nothing to choose from yet: the composer's Send keeps its place at the end.
  if (models.length === 0) return null
  const level = t(names[shown])
  return (
    <div className="flex items-center">
      <DropdownMenu>
        <DropdownMenuTrigger className={trigger} title={t('ask.modelTitle')}>
          <span>
            <span className="text-ink-1">{current?.name ?? t('ask.model')}</span>
            {` · ${level}`}
          </span>
          <ChevronDown className="size-3 shrink-0" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-72">
          <DropdownMenuLabel className="text-[12px] font-normal text-ink-4">
            {t('ask.modelTitle')}
          </DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={current?.id ?? ''}
            onValueChange={(model) =>
              void bus
                .execute('settings.ai.model.set', { value: { feature: 'chat', model } })
                .catch(fail)
            }
          >
            {models.map((model, i) => (
              <Fragment key={model.id}>
                {model.provider !== models[i - 1]?.provider && (
                  <>
                    {i > 0 && <DropdownMenuSeparator />}
                    <DropdownMenuLabel className="pt-2 pb-1 text-[11px] font-medium tracking-[0.04em] text-ink-4 uppercase">
                      {providerNames[model.provider]}
                    </DropdownMenuLabel>
                  </>
                )}
                <DropdownMenuRadioItem value={model.id} className="items-start">
                  <span className="flex flex-col gap-0.5">
                    <span className="flex items-center gap-2">
                      {model.name}
                      {defaultModels[model.provider] === model.id && <Recommended />}
                    </span>
                    <span className="text-[12px] text-ink-4">
                      {t(`ask.modelAbout.${model.id}` as MessageKey)}
                    </span>
                  </span>
                </DropdownMenuRadioItem>
              </Fragment>
            ))}
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <span className="flex-1">{t('ask.effortTitle')}</span>
              <span className="text-[12px] text-ink-4">{level}</span>
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="w-64">
              <DropdownMenuLabel className="text-[12px] font-normal text-ink-4">
                {t('ask.effortHint')}
              </DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={shown}
                onValueChange={(value) =>
                  void bus
                    .execute('settings.ai.effort.set', {
                      value: { feature: 'chat', effort: value as Reasoning },
                    })
                    .catch(fail)
                }
              >
                {levels.map((option) => (
                  <DropdownMenuRadioItem key={option} value={option}>
                    {t(names[option])}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
