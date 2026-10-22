import { useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { Segmented } from '@/shared/ui/controls/Segmented'
import { SettingRow } from '@/shared/ui/SettingRow'
import { SettingsGroup } from '@/shared/ui/SettingsGroup'
import { useNoteTypeDraft } from '../NoteTypeDraft'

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
