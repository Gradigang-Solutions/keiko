import { Button } from '@keiko/ui-web/components/button'
import { useState } from 'react'
import { SettingRow } from '@/shared/ui/SettingRow'
import { TypedConfirm } from '@/shared/ui/dialogs/TypedConfirm'
import { useDevice } from '@/shared/lib/device/DeviceContext'
import { reportFailure } from '@/shared/lib/device/errors'
import { useT } from '@/shared/hooks/i18n/useT'
import { reloadIntoSplash } from '@/shared/lib/screen/splash'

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
