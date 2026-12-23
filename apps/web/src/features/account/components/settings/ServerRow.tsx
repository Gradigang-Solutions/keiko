import { Button } from '@keiko/ui-web/components/button'
import { useState } from 'react'
import { useShellInfo } from '@/shared/hooks/device/useShellInfo'
import { useT } from '@/shared/hooks/i18n/useT'
import { SettingRow } from '@/shared/ui/SettingRow'
import { ServerDialog } from '../ServerDialog'

export function ServerRow() {
  const t = useT()
  const info = useShellInfo()
  const [changing, setChanging] = useState(false)
  if (!info?.server) return null
  const { host } = new URL(info.server)
  return (
    <SettingRow label={t('settings.server')} description={<bdi dir="ltr">{host}</bdi>}>
      <Button variant="outline" size="sm" onClick={() => setChanging(true)}>
        {t('server.change')}
      </Button>
      <ServerDialog
        open={changing}
        leaving={t('server.leaving', { host })}
        onClose={() => setChanging(false)}
      />
    </SettingRow>
  )
}
