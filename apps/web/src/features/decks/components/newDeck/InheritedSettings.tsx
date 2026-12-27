import type { QueryMap } from '@keiko/commands'
import { DEFAULT_NEW_PER_DAY } from '@keiko/core'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useQuery } from '@/shared/hooks/read/useQuery'
import { useSettingValue } from '@/shared/hooks/read/useSettingValue'
import { Notice } from '@/shared/ui/feedback/Notice'
import { FormField } from '@/shared/ui/forms/FormField'

export function InheritedSettings({
  parent,
}: {
  parent: QueryMap['deck.get']['result'] | null | undefined
}) {
  const t = useT()
  const format = useFormat()
  const presets = useQuery('preset.list', undefined)
  const setting = useSettingValue('review.retention')
  const retention = parent?.effective.desiredRetention ?? setting
  if (parent === undefined || retention === undefined) return null
  const preset = parent && presets?.find((each) => each.id === parent.presetId)?.name
  return (
    <FormField label={t('newDeck.settings')}>
      <Notice>
        {t(parent ? 'newDeck.inheritsParent' : 'newDeck.inheritsReview', {
          preset: preset ?? t('deck.noPreset'),
          newPerDay: format.number(parent?.effective.newPerDay ?? DEFAULT_NEW_PER_DAY),
          retention: format.percent(retention),
        })}
      </Notice>
    </FormField>
  )
}
