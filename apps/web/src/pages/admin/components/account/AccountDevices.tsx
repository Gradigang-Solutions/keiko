import type { AdminAccountDetail } from '@keiko/data'
import { Laptop, Smartphone } from 'lucide-react'
import { IconTile } from '@/shared/ui/controls/IconTile'
import { EmptyNote } from '@/shared/ui/feedback/EmptyNote'
import { ItemRow } from '@/shared/ui/rows/ItemRow'
import { SettingsGroup } from '@/shared/ui/SettingsGroup'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useMinute } from '@/shared/hooks/read/useMinute'
import { metaLine } from '@/shared/lib/metaLine'

export function AccountDevices({ devices }: { devices: AdminAccountDetail['devices'] }) {
  const t = useT()
  const format = useFormat()
  const now = useMinute() * 60_000
  return (
    <SettingsGroup title={t('admin.devices')} caption={format.number(devices.length)}>
      {devices.length === 0 && (
        <EmptyNote align="start" inset>
          {t('admin.noDevices')}
        </EmptyNote>
      )}
      {devices.map((device) => {
        const Icon = /ios|android|phone/i.test(device.platform) ? Smartphone : Laptop
        return (
          <ItemRow
            key={device.deviceId}
            icon={<IconTile icon={<Icon />} />}
            title={device.name}
            meta={metaLine([
              device.platform,
              device.lastSyncAt === null
                ? t('settings.neverSynced')
                : format.ago(device.lastSyncAt, now),
            ])}
          />
        )
      })}
    </SettingsGroup>
  )
}
