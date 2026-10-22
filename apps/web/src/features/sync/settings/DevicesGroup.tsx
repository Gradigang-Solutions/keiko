import { Button } from '@keiko/ui-web/components/button'
import { Laptop, Smartphone } from 'lucide-react'
import { useState } from 'react'
import { Confirm } from '@/components/dialogs/Confirm'
import { IconTile } from '@/components/controls/IconTile'
import { Pill } from '@/components/controls/Pill'
import { EmptyNote } from '@/components/feedback/EmptyNote'
import { ItemRow } from '@/components/rows/ItemRow'
import { SettingsGroup } from '@/components/settings/SettingsGroup'
import { useDevice } from '@/lib/device/DeviceContext'
import { reportFailure } from '@/lib/device/errors'
import { useFormat } from '@/lib/i18n/useFormat'
import { metaLine } from '@/lib/i18n/metaLine'
import { useT } from '@/lib/i18n/useT'
import { useMinute } from '@/lib/read/useMinute'
import { useServiceQuery } from '@/lib/read/useServiceQuery'

/** The account's devices, this one marked, the others with remove. */
export function DevicesGroup() {
  const t = useT()
  const format = useFormat()
  const device = useDevice()
  const minute = useMinute()
  const { data: devices, failed, reload } = useServiceQuery('device.list', undefined)
  const [removing, setRemoving] = useState<{ deviceId: string; name: string } | null>(null)
  return (
    <SettingsGroup
      title={t('settings.group.devices')}
      {...(devices ? { caption: t('settings.devicesCount', { count: devices.length }) } : {})}
    >
      {failed && (
        <EmptyNote align="start" inset>
          {t('settings.devicesOffline')}
        </EmptyNote>
      )}
      {devices?.map((other) => {
        const here = other.deviceId === device.deviceId
        const Icon = /ios|android|phone/i.test(other.platform) ? Smartphone : Laptop
        return (
          <ItemRow
            key={other.deviceId}
            icon={<IconTile icon={<Icon />} />}
            title={other.name}
            badge={
              here && (
                <Pill tone="brand" caps>
                  {t('settings.thisDevice')}
                </Pill>
              )
            }
            meta={metaLine([
              other.platform,
              here
                ? t('settings.activeNow')
                : other.lastSyncAt === null
                  ? t('settings.neverSynced')
                  : format.ago(other.lastSyncAt, minute * 60_000),
            ])}
            end={
              !here && (
                <Button variant="ghost" size="sm" onClick={() => setRemoving(other)}>
                  {t('settings.remove')}
                </Button>
              )
            }
          />
        )
      })}
      <Confirm
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={t('settings.removeDeviceTitle', { device: removing?.name ?? '' })}
        body={t('settings.removeDeviceBody')}
        action={t('settings.remove')}
        destructive
        onConfirm={() => {
          if (!removing) return
          device.bus
            .execute('device.remove', { deviceId: removing.deviceId }, { confirmed: true })
            .then(reload)
            .catch((error: unknown) => reportFailure(t, error))
        }}
      />
    </SettingsGroup>
  )
}
