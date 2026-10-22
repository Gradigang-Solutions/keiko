import { Button } from '@keiko/ui-web/components/button'
import { useState } from 'react'
import { SettingRow } from '@/shared/ui/SettingRow'
import { SettingsGroup } from '@/shared/ui/SettingsGroup'
import { useT } from '@/shared/hooks/i18n/useT'
import { DeleteAccountDialog } from './DeleteAccountDialog'

export function DeleteAccountGroup() {
  const t = useT()
  const [asking, setAsking] = useState(false)
  return (
    <SettingsGroup title={t('settings.group.danger')} tone="danger">
      <SettingRow label={t('settings.deleteAccount')} description={t('settings.deleteAccountBody')}>
        <Button variant="dangerOutline" size="sm" onClick={() => setAsking(true)}>
          {t('settings.deleteAccountAction')}
        </Button>
      </SettingRow>
      <DeleteAccountDialog open={asking} onClose={() => setAsking(false)} />
    </SettingsGroup>
  )
}
