import type { ServerSettings } from '@keiko/data'
import { Pill } from '@/shared/ui/controls/Pill'
import { SettingRow } from '@/shared/ui/SettingRow'
import { SettingsGroup } from '@/shared/ui/SettingsGroup'
import { useT } from '@/shared/hooks/i18n/useT'

export function AboutGroup({ settings }: { settings: ServerSettings }) {
  const t = useT()
  return (
    <SettingsGroup title={t('admin.about')}>
      <SettingRow label={t('admin.version')}>
        <span className="font-mono text-ui text-ink-3">{settings.version ?? '–'}</span>
      </SettingRow>
      <SettingRow label={t('admin.metrics')} description={t('admin.metricsInfo')}>
        <Pill tone={settings.metrics ? 'ok' : 'neutral'} caps>
          {t(settings.metrics ? 'admin.metricsOn' : 'admin.metricsOff')}
        </Pill>
      </SettingRow>
    </SettingsGroup>
  )
}
