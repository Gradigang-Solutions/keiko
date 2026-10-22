import { defaultModels, providerNames } from '@keiko/ai'
import type { MessageKey } from '@keiko/i18n'
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerTrigger,
} from '@keiko/ui-web/components/drawer'
import { cn } from '@keiko/ui-web/lib/utils'
import { Check, ChevronDown } from 'lucide-react'
import { Fragment, useState, type ReactNode } from 'react'
import { Pill } from '@/components/controls/Pill'
import { ChevronForward } from '@/components/rows/ChevronForward'
import { useT } from '@/lib/i18n/useT'
import { DrawerHeader } from '../DrawerHeader'
import { modelTrigger, type ModelEffortState } from './useModelEffort'

const row =
  'flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-start text-lead text-ink-1 active:bg-pane'
const tick = <Check className="mt-0.5 size-4 shrink-0 text-brand-text" />

/** Model and effort on phone: the levels replace the models in the sheet, as a submenu would leave the screen. */
export function ModelSheet({ state, label }: { state: ModelEffortState; label: ReactNode }) {
  const t = useT()
  const [levelsShown, setLevelsShown] = useState(false)
  const { models, current, levels, shown, levelName } = state
  const recommended = <Pill tone="brand">{t('ask.recommended')}</Pill>
  return (
    <Drawer onOpenChange={(open) => open && setLevelsShown(false)}>
      <DrawerTrigger className={modelTrigger} title={t('ask.modelTitle')}>
        {label}
        <ChevronDown className="size-3 shrink-0" />
      </DrawerTrigger>
      <DrawerContent className="px-2">
        <DrawerHeader
          title={t(levelsShown ? 'ask.effortTitle' : 'ask.modelTitle')}
          {...(levelsShown ? { onBack: () => setLevelsShown(false) } : {})}
        />
        <DrawerDescription className="sr-only">{t('ask.effortHint')}</DrawerDescription>
        <div className="min-h-0 overflow-y-auto">
          {levelsShown ? (
            <>
              <p className="px-3 pb-1 text-ui text-ink-4">{t('ask.effortHint')}</p>
              {levels.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={option === shown}
                  className={row}
                  onClick={() => {
                    state.setEffort(option)
                    setLevelsShown(false)
                  }}
                >
                  <span className="flex flex-1 items-center gap-2">
                    {levelName(option)}
                    {option === 'medium' && recommended}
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
                    <p className="px-3 pt-3 pb-1 text-caption font-medium tracking-caps text-ink-4 uppercase">
                      {providerNames[model.provider]}
                    </p>
                  )}
                  <button
                    type="button"
                    aria-pressed={model.id === current?.id}
                    className={row}
                    onClick={() => state.setModel(model.id)}
                  >
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="flex items-center gap-2">
                        {model.short ?? model.name}
                        {defaultModels[model.provider] === model.id && recommended}
                      </span>
                      <span className="text-ui text-ink-4">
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
                    <span className="text-ui text-ink-4">{levelName(shown)}</span>
                    <ChevronForward />
                  </button>
                </>
              )}
            </>
          )}
        </div>
      </DrawerContent>
    </Drawer>
  )
}
