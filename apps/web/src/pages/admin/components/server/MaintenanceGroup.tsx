import type { ServerSettings } from '@keiko/data'
import { Input } from '@keiko/ui-web/components/input'
import { useState } from 'react'
import { SettingRow } from '@/shared/ui/SettingRow'
import { SettingsGroup } from '@/shared/ui/SettingsGroup'
import { useT } from '@/shared/hooks/i18n/useT'
import { useAdminRun } from '../../hooks/useAdminRun'

function field(value: string, set: (value: string) => void, commit: () => void) {
  return {
    inputMode: 'numeric' as const,
    value,
    className: 'w-20 text-end font-mono',
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => set(event.target.value),
    onBlur: commit,
    onKeyDown: (event: React.KeyboardEvent) => event.key === 'Enter' && commit(),
  }
}

export function MaintenanceGroup({
  settings,
  onChange,
}: {
  settings: ServerSettings
  onChange: () => void
}) {
  const t = useT()
  const run = useAdminRun(onChange)
  const [days, setDays] = useState(settings.cacheDays?.toString() ?? '')
  const [percent, setPercent] = useState(String(settings.diskWarning))
  const commitDays = () => {
    const value = days.trim() === '' ? null : Number.parseInt(days, 10)
    if (value !== null && !(value >= 1 && value <= 3650)) {
      return setDays(settings.cacheDays?.toString() ?? '')
    }
    if (value !== settings.cacheDays) run('admin.server.cacheDays.set', { days: value })
  }
  const commitPercent = () => {
    const value = Number.parseInt(percent, 10)
    if (!(value >= 1 && value <= 50)) return setPercent(String(settings.diskWarning))
    if (value !== settings.diskWarning) run('admin.server.diskWarning.set', { percent: value })
  }
  return (
    <SettingsGroup title={t('admin.maintenance')}>
      <SettingRow label={t('admin.cacheDays')} description={t('admin.cacheDaysInfo')}>
        <span className="flex items-center gap-2">
          <Input
            aria-label={t('admin.cacheDays')}
            placeholder={t('admin.never')}
            {...field(days, setDays, commitDays)}
          />
          <span className="text-ui text-ink-3">{t('admin.days')}</span>
        </span>
      </SettingRow>
      <SettingRow label={t('admin.diskWarning')} description={t('admin.diskWarningInfo')}>
        <span className="flex items-center gap-2">
          <Input
            aria-label={t('admin.diskWarning')}
            {...field(percent, setPercent, commitPercent)}
          />
          <span className="text-ui text-ink-3">%</span>
        </span>
      </SettingRow>
    </SettingsGroup>
  )
}
