import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@keiko/ui-web/components/alert-dialog'
import { Button } from '@keiko/ui-web/components/button'
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from '@keiko/ui-web/components/command'
import { Popover, PopoverContent, PopoverTrigger } from '@keiko/ui-web/components/popover'
import { Check, ChevronDown, Copy, Plug } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Row } from '@/components/SettingRow'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { useMinute, useQuery } from '@/lib/read'
import { Group, SettingsPage, useSetting } from './rows'

interface Connections {
  endpoint: string
  connections: { clientId: string; name: string; connectedAt: number }[]
}

/**
 * Connected apps (08): apps that read the library and propose changes through MCP (server.md
 * §3.3). The address to add to an app, the apps allowed (each disconnected at once), and the time
 * zone their study days follow. Signed out, there's nothing to connect to.
 */
export function ConnectedAppsSettings() {
  const t = useT()
  const account = useQuery('account.get', undefined)
  const signedIn = Boolean(account?.userId)
  return (
    <SettingsPage title={t('settings.connectedApps')} subtitle={t('settings.connectedAppsBody')}>
      {account !== undefined &&
        (signedIn ? (
          <ConnectionsGroups />
        ) : (
          <Group title={t('settings.group.connect')}>
            <Row label={t('settings.signedOut')} description={t('settings.connectSignedOut')} />
          </Group>
        ))}
      <Group title={t('settings.group.connectedTime')}>
        <TimeZoneRow />
      </Group>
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
      <Group title={t('settings.group.connect')}>
        <Row label={t('settings.mcpAddress')} description={t('settings.mcpAddressBody')} stacked>
          {failed && <p className="text-[13px] text-ink-4">{t('settings.connectionsOffline')}</p>}
          {listed && (
            <div className="flex w-full items-center gap-2">
              <code
                dir="ltr"
                className="min-w-0 flex-1 truncate rounded-lg border border-line-soft bg-pane px-3 py-2 font-mono text-[13px]"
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
      </Group>
      <Group
        title={t('settings.group.connected')}
        {...(listed
          ? { caption: t('settings.connectedCount', { count: listed.connections.length }) }
          : {})}
      >
        {listed?.connections.length === 0 && (
          <p className="px-5 py-4 text-[13px] text-ink-4">{t('settings.noConnections')}</p>
        )}
        {listed?.connections.map((app) => (
          <div
            key={app.clientId}
            className="flex items-center gap-3 border-b border-line-soft px-4 py-3 last:border-b-0 sm:px-5"
          >
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-pane text-ink-3">
              <Plug className="size-4" />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span dir="auto" className="truncate text-[14px] font-medium">
                {app.name}
              </span>
              <span className="text-[12.5px] text-ink-3">
                {t('settings.connectedAgo', { ago: format.ago(app.connectedAt, minute * 60_000) })}
              </span>
            </span>
            <Button variant="ghost" size="sm" onClick={() => setRemoving(app)}>
              {t('settings.disconnect')}
            </Button>
          </div>
        ))}
        <AlertDialog open={removing !== null} onOpenChange={(open) => !open && setRemoving(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {t('settings.disconnectAppTitle', { app: removing?.name ?? '' })}
              </AlertDialogTitle>
              <AlertDialogDescription>{t('settings.disconnectAppBody')}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t('dialog.cancel')}</AlertDialogCancel>
              <AlertDialogAction
                className="bg-red text-on-red hover:bg-red/90"
                onClick={() => {
                  if (!removing) return
                  device.bus
                    .execute(
                      'connection.remove',
                      { clientId: removing.clientId },
                      { confirmed: true },
                    )
                    .then(load)
                    .catch((error: unknown) => reportFailure(t, error))
                }}
              >
                {t('settings.disconnect')}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </Group>
    </>
  )
}

/** This browser's time zone, as the runtime knows it. */
const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

/** A zone as it reads: "America/New York". */
const label = (zone: string) => zone.replaceAll('_', ' ')

/** A zone matches what's typed when its name holds it: "paris" finds Europe/Paris alone. */
const byName = (zone: string, search: string) =>
  label(zone).toLowerCase().includes(search.trim().toLowerCase()) ? 1 : 0

/** The zones the runtime knows, UTC first. */
const zones = () => {
  const known = Intl.supportedValuesOf('timeZone')
  return ['UTC', ...known.filter((zone) => zone !== 'UTC')]
}

/**
 * The time zone connected apps' study days follow (`connectedApps.timeZone`): UTC while unset,
 * found by name; this device's offered first.
 */
function TimeZoneRow() {
  const t = useT()
  const [value, setValue] = useSetting('connectedApps.timeZone')
  const [open, setOpen] = useState(false)
  const [highlighted, setHighlighted] = useState('')
  const all = useMemo(zones, [])
  const here = deviceZone()
  // Opened, the list shows the chosen zone, once: cmdk calls the list's ref on every render.
  const shown = useRef(false)
  const showChosen = (list: HTMLDivElement | null) => {
    if (!list || shown.current) return
    shown.current = true
    list.querySelector('[data-selected="true"]')?.scrollIntoView({ block: 'center' })
  }
  return (
    <Row
      label={t('setting.connectedApps.timeZone')}
      description={t('settings.connectedTimeBody')}
      htmlFor="connected-time-zone"
    >
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next)
          shown.current = false
          setHighlighted(next ? (value ?? 'UTC') : '')
        }}
      >
        <PopoverTrigger asChild>
          <button
            id="connected-time-zone"
            type="button"
            disabled={value === undefined}
            className="flex h-9 w-60 max-w-full items-center gap-2.5 rounded-lg border border-line bg-surface px-2.5 text-start text-[13px] disabled:opacity-50"
          >
            <span dir="ltr" className="min-w-0 flex-1 truncate text-start">
              {value ? label(value) : t('settings.timeZoneUnset')}
            </span>
            <ChevronDown aria-hidden className="size-3.5 shrink-0 opacity-60" />
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-72 p-0">
          <Command value={highlighted} onValueChange={setHighlighted} filter={byName}>
            <CommandInput placeholder={t('settings.timeZoneSearch')} />
            <CommandList className="max-h-[min(360px,50dvh)]" ref={showChosen}>
              <CommandEmpty>{t('settings.timeZoneNone')}</CommandEmpty>
              {[here, ...all.filter((zone) => zone !== here)].map((zone) => (
                <CommandItem
                  key={zone}
                  value={zone}
                  className="gap-2.5 text-[13px]"
                  onSelect={() => {
                    setValue(zone)
                    setOpen(false)
                  }}
                >
                  <span dir="ltr" className="min-w-0 flex-1 truncate text-start">
                    {label(zone)}
                  </span>
                  {zone === here && (
                    <span className="text-[11.5px] text-ink-4">{t('settings.timeZoneHere')}</span>
                  )}
                  {zone === value && <Check aria-hidden className="size-3.5 text-ink-1" />}
                </CommandItem>
              ))}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </Row>
  )
}
