import { presetSettings, type EffectiveDeckSettings } from '@keiko/core'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@keiko/ui-web/components/collapsible'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@keiko/ui-web/components/select'
import { ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { useT } from '@/shared/hooks/i18n/useT'
import { ParsedInput } from '@/shared/ui/forms/ParsedInput'
import { numberOf } from '@/shared/lib/parse'
import { AdvancedStudySettings } from './AdvancedStudySettings'
import { StudySettingRow, type StudyRows } from './StudySettingRow'
import { heldTo, type ParentLimits } from '../../lib/settingsDraft'
import { Panel } from '@/shared/ui/panel/Panel'
import { Section } from '@/shared/ui/panel/Section'

export function StudySettings({
  effective,
  subdecks,
  parentLimits,
  ...row
}: StudyRows & {
  effective: EffectiveDeckSettings
  subdecks?: number
  parentLimits?: ParentLimits
}) {
  const t = useT()
  const [advanced, setAdvanced] = useState(false)
  const { onSet } = row
  const before = row.inherited.values
  const held = (key: 'newPerDay' | 'maxReviewsPerDay') => {
    const parent = heldTo(parentLimits, key, effective)
    return (
      parent && (
        <span className="text-meta text-amber">
          {t('settings.heldTo', { limit: parent.limit, deck: parent.name })}
        </span>
      )
    )
  }
  return (
    <>
      <Section
        title={t('settings.dailyLimits')}
        heading="label"
        end={
          subdecks !== undefined && (
            <span className="text-meta text-ink-2">{t('decks.scope', { count: subdecks })}</span>
          )
        }
      >
        <Panel clip="hidden">
          <StudySettingRow
            name="newPerDay"
            label={t('settings.newPerDay')}
            inheritedText={String(before.newPerDay)}
            note={held('newPerDay')}
            {...row}
          >
            <ParsedInput
              live
              value={String(effective.newPerDay)}
              parse={numberOf(presetSettings.shape.newPerDay)}
              onCommit={(v) => onSet('newPerDay', v)}
            />
          </StudySettingRow>
          <StudySettingRow
            name="maxReviewsPerDay"
            label={t('settings.maxReviewsPerDay')}
            inheritedText={String(before.maxReviewsPerDay)}
            note={held('maxReviewsPerDay')}
            {...row}
          >
            <ParsedInput
              live
              value={String(effective.maxReviewsPerDay)}
              parse={numberOf(presetSettings.shape.maxReviewsPerDay)}
              onCommit={(v) => onSet('maxReviewsPerDay', v)}
            />
          </StudySettingRow>
        </Panel>
      </Section>
      <Section title={t('decks.settings')} heading="label">
        <Panel clip="hidden">
          <StudySettingRow
            name="scheduler"
            label={t('settings.scheduler')}
            inheritedText={before.scheduler === 'fsrs' ? 'FSRS' : 'SM-2'}
            {...row}
          >
            <Select value={effective.scheduler} onValueChange={(v) => onSet('scheduler', v)}>
              <SelectTrigger className="h-8 w-28 text-ui">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="fsrs">FSRS</SelectItem>
                <SelectItem value="sm2">SM-2</SelectItem>
              </SelectContent>
            </Select>
          </StudySettingRow>
          {effective.scheduler === 'fsrs' && (
            <StudySettingRow
              name="desiredRetention"
              label={t('settings.retention')}
              inheritedText={`${Math.round(before.desiredRetention * 100)}%`}
              {...row}
            >
              <ParsedInput
                live
                value={String(Math.round(effective.desiredRetention * 100))}
                parse={numberOf(presetSettings.shape.desiredRetention, 0.01)}
                onCommit={(v) => onSet('desiredRetention', v)}
                suffix="%"
              />
            </StudySettingRow>
          )}
          <StudySettingRow name="order" label={t('settings.order')} {...row}>
            <Select value={effective.order} onValueChange={(v) => onSet('order', v)}>
              <SelectTrigger className="h-8 w-40 text-ui">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(['reviewsFirst', 'newFirst', 'mixed'] as const).map((order) => (
                  <SelectItem key={order} value={order}>
                    {t(`settings.order.${order}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </StudySettingRow>
          <Collapsible open={advanced} onOpenChange={setAdvanced}>
            <CollapsibleTrigger className="flex w-full items-center gap-1.5 px-3.5 py-3 text-ui font-medium text-ink-3">
              <ChevronRight
                className={`size-3.5 transition-transform rtl:-scale-x-100 ${advanced ? 'rotate-90' : ''}`}
              />
              {t('settings.advanced')}
            </CollapsibleTrigger>
            <CollapsibleContent className="flex flex-col border-t border-line-soft">
              <AdvancedStudySettings effective={effective} {...row} />
            </CollapsibleContent>
          </Collapsible>
        </Panel>
      </Section>
    </>
  )
}
