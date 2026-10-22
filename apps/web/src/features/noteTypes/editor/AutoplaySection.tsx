import { useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { Segmented } from '@/components/controls/Segmented'
import { SettingRow } from '@/components/settings/SettingRow'
import { SettingsGroup } from '@/components/settings/SettingsGroup'
import { useNoteTypeDraft } from '../NoteTypeDraft'

/** Whether the type's cards play their audio as the setting says, or never. */
export function AutoplaySection() {
  const t = useT()
  const run = useRun()
  const { type } = useNoteTypeDraft()
  return (
    <SettingsGroup title={t('settings.review')}>
      <SettingRow label={t('settings.autoplayAudio')} description={t('noteTypes.autoplayBody')}>
        <Segmented
          label={t('settings.autoplayAudio')}
          value={type.autoplay === false ? 'off' : 'setting'}
          options={[
            { value: 'setting', label: t('noteTypes.autoplay.setting') },
            { value: 'off', label: t('noteTypes.autoplay.off') },
          ]}
          onChange={(next) =>
            run('noteType.update', { noteTypeId: type.id, autoplay: next === 'setting' })
          }
        />
      </SettingRow>
    </SettingsGroup>
  )
}
