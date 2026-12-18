import type { RegistrationMode } from '@keiko/data'
import { Segmented } from '@/shared/ui/controls/Segmented'
import { SettingRow } from '@/shared/ui/SettingRow'
import { SettingsGroup } from '@/shared/ui/SettingsGroup'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { useServiceQuery } from '@/shared/hooks/read/useServiceQuery'

const modes = ['open', 'invite', 'closed'] as const

export function RegistrationGroup() {
  const t = useT()
  const { bus } = useDevice()
  const { data, reload } = useServiceQuery('admin.registration.get', undefined)
  const set = (mode: RegistrationMode) =>
    bus
      .execute('admin.registration.mode.set', { mode })
      .then(reload)
      .catch((error: unknown) => reportFailure(t, error))
  return (
    <SettingsGroup title={t('admin.signUps')}>
      <SettingRow
        label={t('admin.whoSignsUp')}
        description={t(
          data?.locked ? 'admin.modeLocked' : `admin.mode.${data?.mode ?? 'open'}Info`,
        )}
      >
        {data?.locked ? (
          <span className="text-body text-ink-3">{t(`admin.mode.${data.mode}`)}</span>
        ) : (
          <Segmented<RegistrationMode>
            label={t('admin.whoSignsUp')}
            value={data?.mode}
            options={modes.map((value) => ({ value, label: t(`admin.mode.${value}`) }))}
            onChange={set}
          />
        )}
      </SettingRow>
    </SettingsGroup>
  )
}
