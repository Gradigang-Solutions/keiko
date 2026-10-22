import { Button } from '@keiko/ui-web/components/button'
import { toast } from '@keiko/ui-web/components/sonner'
import { SettingRow } from '@/components/settings/SettingRow'
import { SettingsGroup } from '@/components/settings/SettingsGroup'
import { useT } from '@/lib/i18n/useT'
import { useSync } from '@/lib/sync/context'
import { useSyncView } from '@/lib/sync/view'
import { useDrastic } from '../dialogs/useDrastic'

/** Download or Upload the whole library by hand. */
export function TroubleshootingGroup() {
  const t = useT()
  const sync = useSync()
  const view = useSyncView(sync)
  const drastic = useDrastic(() => toast(t('settings.done')))
  return (
    <SettingsGroup
      title={t('settings.group.troubleshooting')}
      caption={t('settings.troubleshootingBody')}
    >
      <SettingRow
        label={t('confirm.discardTitle')}
        description={t('settings.discardBody', { count: view.pending })}
      >
        <Button
          variant="dangerOutline"
          size="sm"
          disabled={view.pending === 0}
          onClick={() => drastic.ask('discard')}
        >
          {t('settings.discard', { count: view.pending })}
        </Button>
      </SettingRow>
      <SettingRow label={t('confirm.overwriteTitle')} description={t('settings.overwriteBody')}>
        <Button variant="dangerOutline" size="sm" onClick={() => drastic.ask('overwrite')}>
          {t('settings.overwrite')}
        </Button>
      </SettingRow>
      {drastic.dialog}
    </SettingsGroup>
  )
}
