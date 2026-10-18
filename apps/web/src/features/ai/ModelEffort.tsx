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
import { cn } from 'cn'
import { Check, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import {
  Dialog,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@keiko/ui-web/components/dialog'
import { Fragment, useState } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'
import { useQuery, useSettingValue } from '@/lib/read'
import { PhoneSheet } from './PhoneSheet'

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

/** The provider's default model, and the default effort (medium): what most work needs. */
function Recommended() {
  const t = useT()
  return (
    <span className="rounded-full bg-brand-soft px-1.5 py-px text-[10.5px] font-medium text-brand-text">
      {t('ask.recommended')}
    </span>
  )
}

/**
 * The model Ask AI uses on this device and how hard it thinks, in the composer as AI chats have
 * them: one menu, each model with what it's for, effort a submenu with the provider's own levels.
 * On a phone, a bottom sheet: the models, and Effort opening the levels in their place (a submenu
 * would leave the screen).
 * The same settings as Settings → AI (`ai.model`, `ai.effort`), Ask AI's own.
 */
export function ModelEffort() {
  const t = useT()
  const { bus } = useDevice()
  const phone = usePhone()
  // On a phone, the sheet shows the models, or the effort's levels in their place.
  const [levelsShown, setLevelsShown] = useState(false)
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
  const setModel = (model: string) =>
    void bus.execute('settings.ai.model.set', { value: { feature: 'chat', model } }).catch(fail)
  const setEffort = (value: Reasoning) =>
    void bus
      .execute('settings.ai.effort.set', { value: { feature: 'chat', effort: value } })
      .catch(fail)
  const label = (
    <span>
      <span className="text-ink-1">
        {current ? (current.short ?? current.name) : t('ask.model')}
      </span>
      {` · ${level}`}
    </span>
  )
  if (phone) {
    const row =
      'flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-start text-[15px] text-ink-1 active:bg-pane'
    const heading = 'px-3 pt-3 pb-1 text-[11px] font-medium tracking-[0.04em] text-ink-4 uppercase'
    const tick = <Check className="mt-0.5 size-4 shrink-0 text-brand-text" />
    return (
      <Dialog onOpenChange={(open) => open && setLevelsShown(false)}>
        <DialogTrigger className={trigger} title={t('ask.modelTitle')}>
          {label}
          <ChevronDown className="size-3 shrink-0" />
        </DialogTrigger>
        <PhoneSheet>
          {levelsShown ? (
            <div className="flex items-center gap-1 pb-1">
              <button
                type="button"
                aria-label={t('ask.back')}
                className="flex size-9 items-center justify-center rounded-full text-ink-2 active:bg-pane"
                onClick={() => setLevelsShown(false)}
              >
                <ChevronLeft className="size-5 rtl:-scale-x-100" />
              </button>
              <DialogTitle className="text-[15px] font-semibold">
                {t('ask.effortTitle')}
              </DialogTitle>
            </div>
          ) : (
            <DialogTitle className="sr-only">{t('ask.modelTitle')}</DialogTitle>
          )}
          <DialogDescription className="sr-only">{t('ask.effortHint')}</DialogDescription>
          <div className="min-h-0 overflow-y-auto">
            {levelsShown ? (
              <>
                <p className="px-3 pb-1 text-[13px] text-ink-4">{t('ask.effortHint')}</p>
                {levels.map((option) => (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={option === shown}
                    className={row}
                    onClick={() => {
                      setEffort(option)
                      setLevelsShown(false)
                    }}
                  >
                    <span className="flex flex-1 items-center gap-2">
                      {t(names[option])}
                      {option === 'medium' && <Recommended />}
                    </span>
                    {option === shown && tick}
                  </button>
                ))}
              </>
            ) : (
              <>
                {models.map((model, i) => (
                  <Fragment key={model.id}>
                    {model.provider !== models[i - 1]?.provider && (
                      <p className={heading}>{providerNames[model.provider]}</p>
                    )}
                    <button
                      type="button"
                      aria-pressed={model.id === current?.id}
                      className={row}
                      onClick={() => setModel(model.id)}
                    >
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="flex items-center gap-2">
                          {model.short ?? model.name}
                          {defaultModels[model.provider] === model.id && <Recommended />}
                        </span>
                        <span className="text-[13px] text-ink-4">
                          {t(`ask.modelAbout.${model.id}` as MessageKey)}
                        </span>
                      </span>
                      {model.id === current?.id && tick}
                    </button>
                  </Fragment>
                ))}
                {levels.length > 0 && (
                  <>
                    <div className="mx-3 my-1 border-t border-line-soft" />
                    <button
                      type="button"
                      className={cn(row, 'items-center')}
                      onClick={() => setLevelsShown(true)}
                    >
                      <span className="flex-1">{t('ask.effortTitle')}</span>
                      <span className="text-[13px] text-ink-4">{level}</span>
                      <ChevronRight className="size-4 shrink-0 text-ink-4 rtl:-scale-x-100" />
                    </button>
                  </>
                )}
              </>
            )}
          </div>
        </PhoneSheet>
      </Dialog>
    )
  }
  return (
    <div className="flex items-center">
      <DropdownMenu>
        <DropdownMenuTrigger className={trigger} title={t('ask.modelTitle')}>
          {label}
          <ChevronDown className="size-3 shrink-0" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-72">
          <DropdownMenuRadioGroup value={current?.id ?? ''} onValueChange={setModel}>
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
                      {model.short ?? model.name}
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
                onValueChange={(value) => setEffort(value as Reasoning)}
              >
                {levels.map((option) => (
                  <DropdownMenuRadioItem key={option} value={option} className="gap-2">
                    {t(names[option])}
                    {option === 'medium' && <Recommended />}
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
