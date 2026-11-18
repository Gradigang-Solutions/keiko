import { Button } from '@keiko/ui-web/components/button'
import { Laptop, Smartphone } from 'lucide-react'
import { useState } from 'react'
import { Confirm } from '@/shared/ui/dialogs/Confirm'
import { IconTile } from '@/shared/ui/controls/IconTile'
import { Pill } from '@/shared/ui/controls/Pill'
import { EmptyNote } from '@/shared/ui/feedback/EmptyNote'
import { ItemRow } from '@/shared/ui/rows/ItemRow'
import { SettingsGroup } from '@/shared/ui/SettingsGroup'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { metaLine } from '@/shared/lib/metaLine'
import { useT } from '@/shared/hooks/i18n/useT'
import { useMinute } from '@/shared/hooks/read/useMinute'
import { useServiceQuery } from '@/shared/hooks/read/useServiceQuery'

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
