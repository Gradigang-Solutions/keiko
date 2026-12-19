import type { Registration, RegistrationMode } from '@keiko/data'
import { Segmented } from '@/shared/ui/controls/Segmented'
import { SettingRow } from '@/shared/ui/SettingRow'
import { SettingsGroup } from '@/shared/ui/SettingsGroup'
import { useT } from '@/shared/hooks/i18n/useT'
import { useAdminRun } from '../../hooks/useAdminRun'

const modes = ['open', 'invite', 'closed'] as const

export function RegistrationGroup({
  registration,
  onChange,
}: {
  registration: Registration
  onChange: () => void
}) {
  const t = useT()
  const run = useAdminRun(onChange)
  const { mode, locked } = registration
  return (
    <SettingsGroup title={t('admin.signUps')}>
      <SettingRow
        label={t('admin.whoSignsUp')}
        description={t(locked ? 'admin.modeLocked' : `admin.mode.${mode}Info`)}
      >
        {locked ? (
          <span className="text-body text-ink-3">{t(`admin.mode.${mode}`)}</span>
        ) : (
          <Segmented<RegistrationMode>
            label={t('admin.whoSignsUp')}
            value={mode}
            options={modes.map((value) => ({ value, label: t(`admin.mode.${value}`) }))}
            onChange={(next) => run('admin.registration.mode.set', { mode: next })}
          />
        )}
      </SettingRow>
    </SettingsGroup>
  )
}
