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
import { useT } from '@/lib/i18n/useT'
import { ParsedInput } from '@/components/forms/ParsedInput'
import { numberOf } from '@/components/forms/parse'
import { AdvancedStudySettings } from './AdvancedStudySettings'
import { StudySettingRow } from './StudySettingRow'
import type { Own, SetStudySetting } from './settingsDraft'

/** A deck's or preset's study settings: limits, scheduler, retention and order, then the advanced ones. */
export function StudySettings({
  effective,
  own,
  onSet,
}: {
  effective: EffectiveDeckSettings
  own: Own
  onSet: SetStudySetting
}) {
  const t = useT()
  const [advanced, setAdvanced] = useState(false)
  const row = { own, onSet }
  return (
    <div className="flex flex-col">
      <StudySettingRow name="newPerDay" label={t('settings.newPerDay')} {...row}>
        <ParsedInput
          value={String(effective.newPerDay)}
          parse={numberOf(presetSettings.shape.newPerDay)}
          onCommit={(v) => onSet('newPerDay', v)}
        />
      </StudySettingRow>
      <StudySettingRow name="maxReviewsPerDay" label={t('settings.maxReviewsPerDay')} {...row}>
        <ParsedInput
          value={String(effective.maxReviewsPerDay)}
          parse={numberOf(presetSettings.shape.maxReviewsPerDay)}
          onCommit={(v) => onSet('maxReviewsPerDay', v)}
        />
      </StudySettingRow>
      <StudySettingRow name="scheduler" label={t('settings.scheduler')} {...row}>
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
        <StudySettingRow name="desiredRetention" label={t('settings.retention')} {...row}>
          <ParsedInput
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
      <Collapsible open={advanced} onOpenChange={setAdvanced} className="mt-2">
        <CollapsibleTrigger className="flex items-center gap-1.5 py-1.5 text-ui font-medium text-ink-3">
          <ChevronRight
            className={`size-3.5 transition-transform rtl:-scale-x-100 ${advanced ? 'rotate-90' : ''}`}
          />
          {t('settings.advanced')}
        </CollapsibleTrigger>
        <CollapsibleContent className="flex flex-col">
          <AdvancedStudySettings effective={effective} own={own} onSet={onSet} />
        </CollapsibleContent>
      </Collapsible>
    </div>
  )
}
