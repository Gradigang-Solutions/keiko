import { defaultModels, providerNames, type Reasoning } from '@keiko/ai'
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
import { Fragment, type ReactNode } from 'react'
import { Pill } from '@/components/controls/Pill'
import { useT } from '@/lib/i18n/useT'
import { modelTrigger, type ModelEffortState } from './useModelEffort'

/** Model and effort on wide: the models, with the levels in a submenu. */
export function ModelMenu({ state, label }: { state: ModelEffortState; label: ReactNode }) {
  const t = useT()
  const { models, current, levels, shown, levelName } = state
  const recommended = <Pill tone="brand">{t('ask.recommended')}</Pill>
  return (
    <div className="flex items-center">
      <DropdownMenu>
        <DropdownMenuTrigger className={modelTrigger} title={t('ask.modelTitle')}>
          {label}
          <ChevronDown className="size-3 shrink-0" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-72">
          <DropdownMenuRadioGroup value={current?.id ?? ''} onValueChange={state.setModel}>
            {models.map((model, i) => (
              <Fragment key={model.id}>
                {model.provider !== models[i - 1]?.provider && (
                  <>
                    {i > 0 && <DropdownMenuSeparator />}
                    <DropdownMenuLabel className="pt-2 pb-1 text-caption font-medium tracking-caps text-ink-4 uppercase">
                      {providerNames[model.provider]}
                    </DropdownMenuLabel>
                  </>
                )}
                <DropdownMenuRadioItem value={model.id} className="items-start">
                  <span className="flex flex-col gap-0.5">
                    <span className="flex items-center gap-2">
                      {model.short ?? model.name}
                      {defaultModels[model.provider] === model.id && recommended}
                    </span>
                    <span className="text-meta text-ink-4">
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
              <span className="text-meta text-ink-4">{levelName(shown)}</span>
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="w-64">
              <DropdownMenuLabel className="text-meta font-normal text-ink-4">
                {t('ask.effortHint')}
              </DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={shown}
                onValueChange={(value) => state.setEffort(value as Reasoning)}
              >
                {levels.map((option) => (
                  <DropdownMenuRadioItem key={option} value={option} className="gap-2">
                    {levelName(option)}
                    {option === 'medium' && recommended}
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
