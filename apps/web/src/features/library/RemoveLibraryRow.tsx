import { Button } from '@keiko/ui-web/components/button'
import { useState } from 'react'
import { SettingRow } from '@/components/settings/SettingRow'
import { TypedConfirm } from '@/components/dialogs/TypedConfirm'
import { useDevice } from '@/lib/device/DeviceContext'
import { reportFailure } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { reloadIntoSplash } from '@/lib/screen/splash'

export function RemoveLibraryRow() {
  const t = useT()
  const device = useDevice()
  const [asking, setAsking] = useState(false)
  return (
    <SettingRow label={t('settings.libraryRemove')} description={t('settings.libraryRemoveBody')}>
      <Button variant="dangerOutline" size="sm" onClick={() => setAsking(true)}>
        {t('settings.libraryRemoveAction')}
      </Button>
      {asking && (
        <TypedConfirm
          word="remove"
          title="confirm.removeTitle"
          action="confirm.removeAction"
          body="confirm.removeBody"
          onConfirm={async () => {
            try {
              await device.registry.remove(device.library.id)
              reloadIntoSplash()
            } catch (error) {
              reportFailure(t, error)
            }
          }}
          onCancel={() => setAsking(false)}
        />
      )}
    </SettingRow>
  )
}
