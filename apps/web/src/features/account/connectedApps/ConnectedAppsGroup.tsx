import type { QueryMap } from '@keiko/commands'
import { Button } from '@keiko/ui-web/components/button'
import { Plug } from 'lucide-react'
import { useState } from 'react'
import { Confirm } from '@/components/dialogs/Confirm'
import { IconTile } from '@/components/controls/IconTile'
import { EmptyNote } from '@/components/feedback/EmptyNote'
import { ItemRow } from '@/components/rows/ItemRow'
import { SettingsGroup } from '@/components/settings/SettingsGroup'
import { useDevice } from '@/lib/device/DeviceContext'
import { reportFailure } from '@/lib/device/errors'
import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { useMinute } from '@/lib/read/useMinute'

type Connection = QueryMap['connection.list']['result']['connections'][number]

/** The apps connected to this account, each with disconnect. */
export function ConnectedAppsGroup({
  connections,
  onChange,
}: {
  connections: Connection[] | undefined
  onChange: () => void
}) {
  const t = useT()
  const format = useFormat()
  const device = useDevice()
  const minute = useMinute()
  const [removing, setRemoving] = useState<{ clientId: string; name: string } | null>(null)
  return (
    <SettingsGroup
      title={t('settings.group.connected')}
      {...(connections
        ? { caption: t('settings.connectedCount', { count: connections.length }) }
        : {})}
    >
      {connections?.length === 0 && (
        <EmptyNote align="start" inset>
          {t('settings.noConnections')}
        </EmptyNote>
      )}
      {connections?.map((app) => (
        <ItemRow
          key={app.clientId}
          icon={<IconTile icon={<Plug />} />}
          title={app.name}
          meta={t('settings.connectedAgo', { ago: format.ago(app.connectedAt, minute * 60_000) })}
          end={
            <Button variant="ghost" size="sm" onClick={() => setRemoving(app)}>
              {t('settings.disconnect')}
            </Button>
          }
        />
      ))}
      <Confirm
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={t('settings.disconnectAppTitle', { app: removing?.name ?? '' })}
        body={t('settings.disconnectAppBody')}
        action={t('settings.disconnect')}
        destructive
        onConfirm={() => {
          if (!removing) return
          device.bus
            .execute('connection.remove', { clientId: removing.clientId }, { confirmed: true })
            .then(onChange)
            .catch((error: unknown) => reportFailure(t, error))
        }}
      />
    </SettingsGroup>
  )
}
