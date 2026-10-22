import { Confirm } from '@/components/Confirm'
import { Button } from '@keiko/ui-web/components/button'
import { Check, Copy, Plug } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Row } from '@/components/SettingRow'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { useMinute, useQuery } from '@/lib/read'
import { SettingsPage, useSetting } from './rows'
import { IconTile } from '@/components/controls/IconTile'
import { EmptyNote } from '@/components/feedback/EmptyNote'
import { SearchSelect } from '@/components/forms/select/SearchSelect'
import { ItemRow } from '@/components/rows/ItemRow'
import { SettingsGroup } from '@/components/settings/SettingsGroup'

interface Connections {
  endpoint: string
  connections: { clientId: string; name: string; connectedAt: number }[]
}

export function ConnectedAppsSettings() {
  const t = useT()
  const account = useQuery('account.get', undefined)
  const signedIn = Boolean(account?.userId)
  return (
    <SettingsPage title={t('settings.connectedApps')}>
      {account !== undefined &&
        (signedIn ? (
          <ConnectionsGroups />
        ) : (
          <SettingsGroup title={t('settings.group.connect')}>
            <Row label={t('settings.signedOut')} description={t('settings.connectSignedOut')} />
          </SettingsGroup>
        ))}
      <SettingsGroup title={t('settings.group.connectedTime')}>
        <TimeZoneRow />
      </SettingsGroup>
    </SettingsPage>
  )
}

function ConnectionsGroups() {
  const t = useT()
  const format = useFormat()
  const device = useDevice()
  const minute = useMinute()
  const [listed, setListed] = useState<Connections | null>(null)
  const [failed, setFailed] = useState(false)
  const [copied, setCopied] = useState(false)
  const [removing, setRemoving] = useState<{ clientId: string; name: string } | null>(null)
  const load = () =>
    device.bus
      .query('connection.list')
      .then((list) => {
        setListed(list)
        setFailed(false)
      })
      .catch(() => setFailed(true))
  useEffect(() => {
    void load()
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- once, and after a disconnection
  }, [])
  return (
    <>
      <SettingsGroup title={t('settings.group.connect')}>
        <Row label={t('settings.mcpAddress')} description={t('settings.mcpAddressBody')} stacked>
          {failed && <p className="text-ui text-ink-4">{t('settings.connectionsOffline')}</p>}
          {listed && (
            <div className="flex w-full items-center gap-2">
              <code
                dir="ltr"
                className="min-w-0 flex-1 truncate rounded-lg border border-line-soft bg-pane px-3 py-2 font-mono text-ui"
              >
                {listed.endpoint}
              </code>
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  void navigator.clipboard.writeText(listed.endpoint).then(() => setCopied(true))
                }
              >
                {copied ? <Check /> : <Copy />}
                {copied ? t('settings.copied') : t('settings.copy')}
              </Button>
            </div>
          )}
        </Row>
      </SettingsGroup>
      <SettingsGroup
        title={t('settings.group.connected')}
        {...(listed
          ? { caption: t('settings.connectedCount', { count: listed.connections.length }) }
          : {})}
      >
        {listed?.connections.length === 0 && (
          <EmptyNote align="start" inset>
            {t('settings.noConnections')}
          </EmptyNote>
        )}
        {listed?.connections.map((app) => (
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
              .then(load)
              .catch((error: unknown) => reportFailure(t, error))
          }}
        />
      </SettingsGroup>
    </>
  )
}

const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

const label = (zone: string) => zone.replaceAll('_', ' ')

const byName = (zone: string, search: string) =>
  label(zone).toLowerCase().includes(search.trim().toLowerCase()) ? 1 : 0

const zones = () => {
  const known = Intl.supportedValuesOf('timeZone')
  return ['UTC', ...known.filter((zone) => zone !== 'UTC')]
}

function TimeZoneRow() {
  const t = useT()
  const [value, setValue] = useSetting('connectedApps.timeZone')
  const all = useMemo(zones, [])
  const here = deviceZone()
  return (
    <Row
      label={t('setting.connectedApps.timeZone')}
      description={t('settings.connectedTimeBody')}
      htmlFor="connected-time-zone"
    >
      <SearchSelect
        id="connected-time-zone"
        value={value ?? undefined}
        disabled={value === undefined}
        trigger={
          <span dir="ltr" className="min-w-0 flex-1 truncate text-start">
            {value ? label(value) : t('settings.timeZoneUnset')}
          </span>
        }
        groups={[
          {
            items: [here, ...all.filter((zone) => zone !== here)].map((zone) => ({
              value: zone,
              content: (
                <>
                  <span dir="ltr" className="min-w-0 flex-1 truncate text-start">
                    {label(zone)}
                  </span>
                  {zone === here && (
                    <span className="text-caption text-ink-4">{t('settings.timeZoneHere')}</span>
                  )}
                </>
              ),
            })),
          },
        ]}
        placeholder={t('settings.timeZoneSearch')}
        empty={t('settings.timeZoneNone')}
        filter={byName}
        onSelect={setValue}
      />
    </Row>
  )
}
