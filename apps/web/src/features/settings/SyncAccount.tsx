import { Button } from '@keiko/ui-web/components/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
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
import { Input } from '@keiko/ui-web/components/input'
import { Switch } from '@keiko/ui-web/components/switch'
import { toast } from '@keiko/ui-web/components/sonner'
import { cn } from 'cn'
import { Check, Laptop, RefreshCw, Smartphone, TriangleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import { SignInDialog, useFreshSignIn } from '@/features/account'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { useMinute, useQuery, useRead } from '@/lib/read'
import { statusLine, useDrastic, useSince, useSyncView } from '@/features/sync'
import { useSync } from '@/lib/syncContext'
import { Group, Row, SettingsPage, useSetting } from './rows'
import { Avatar } from '@/components/Avatar'

/**
 * Sync & account (08g): the account, sync and its switches, this account's devices,
 * troubleshooting (discard local changes, overwrite the server), deleting the account. Signed
 * out, it offers signing in; the switches stay (they're this device's).
 */
export function SyncAccountSettings() {
  const t = useT()
  const account = useRead(({ local }) => local.get('account', 'device'), [])
  const signedIn = Boolean(account?.userId)
  const [signingIn, setSigningIn] = useState(false)
  return (
    <SettingsPage title={t('settings.sync')}>
      {account !== undefined &&
        (signedIn ? (
          <AccountGroup />
        ) : (
          <Group title={t('settings.group.account')}>
            <Row label={t('settings.signedOut')} description={t('settings.signedOutBody')}>
              <Button size="sm" onClick={() => setSigningIn(true)}>
                {t('signIn.title')}
              </Button>
            </Row>
          </Group>
        ))}
      <SyncGroup signedIn={signedIn} />
      {signedIn && <DevicesGroup />}
      {signedIn && <TroubleshootingGroup />}
      {signedIn && <DangerZone />}
      <SignInDialog mode={signingIn ? 'signIn' : null} onClose={() => setSigningIn(false)} />
    </SettingsPage>
  )
}

function AccountGroup() {
  const t = useT()
  const device = useDevice()
  const sync = useSync()
  const account = useRead(({ local }) => local.get('account', 'device'), [])
  if (!account?.userId) return null
  const name = account.name || device.library.profile?.name || ''
  const signOut = () =>
    void device.bus
      .execute('account.signOut', undefined, { confirmed: true })
      .then(() => sync.accountChanged())
      .catch((error: unknown) => reportFailure(t, error))
  // Both open over any screen (the palette too): the app's account surfaces.
  const editProfile = () => void device.bus.execute('ui.profileEditor.open').catch(console.error)
  const newKey = () => void device.bus.execute('ui.recoveryKey.replace').catch(console.error)
  return (
    <Group title={t('settings.group.account')}>
      <div className="flex flex-wrap items-center gap-4 border-b border-line-soft px-4 py-4 sm:px-5">
        <span className="scale-[1.6] p-2">
          <Avatar name={name} image={account.image} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span dir="auto" className="truncate text-[15px] font-semibold">
            {name}
          </span>
          {account.email && (
            <span dir="auto" className="truncate text-[13px] text-ink-3">
              {account.email}
            </span>
          )}
        </span>
        <Button variant="outline" size="sm" onClick={editProfile}>
          {t('settings.editProfile')}
        </Button>
      </div>
      <Row label={t('settings.recoveryKey')} description={t('settings.recoveryKeyBody')}>
        <Button variant="outline" size="sm" onClick={newKey}>
          {t('settings.newRecoveryKey')}
        </Button>
      </Row>
      <Row label={t('settings.signOut')} description={t('settings.signOutBody')}>
        <Button variant="outline" size="sm" onClick={signOut}>
          {t('settings.signOut')}
        </Button>
      </Row>
    </Group>
  )
}

/**
 * What the account's files take on the server, against what it may take: read from the server
 * when the page opens and after each sync; hidden while it can't be read (offline).
 */
function StorageRow({ syncedAt }: { syncedAt: number | null }) {
  const t = useT()
  const format = useFormat()
  const { bus } = useDevice()
  const [usage, setUsage] = useState<{ used: number; quota: number } | null>(null)
  useEffect(() => {
    let live = true
    bus
      .query('storage.usage.get')
      .then((next) => live && setUsage(next))
      .catch(() => live && setUsage(null))
    return () => {
      live = false
    }
  }, [bus, syncedAt])
  if (!usage) return null
  const share = usage.quota > 0 ? Math.min(1, usage.used / usage.quota) : 0
  return (
    <Row
      label={t('settings.storage')}
      description={t('settings.storageUsed', {
        used: format.bytes(usage.used),
        quota: format.bytes(usage.quota),
      })}
    >
      <span className="h-1.5 w-32 overflow-hidden rounded-sm bg-line-soft">
        <span
          className={cn('block h-full', share > 0.9 ? 'bg-amber' : 'bg-brand')}
          style={{ width: `${share * 100}%` }}
        />
      </span>
    </Row>
  )
}

function SyncGroup({ signedIn }: { signedIn: boolean }) {
  const t = useT()
  const sync = useSync()
  const view = useSyncView(sync)
  const since = useSince(view.lastSyncedAt)
  const cards = useQuery('card.count', { query: '' })
  const topics = useQuery('topic.list', {})
  const [auto, setAuto] = useSetting('sync.auto')
  const [media, setMedia] = useSetting('sync.media')
  const [rebase, setRebase] = useSetting('sync.autoRebase')
  const ok = view.state === 'idle' && view.phase === 'idle' && view.pending === 0
  const warn = view.state === 'blocked' || view.state === 'failed' || view.phase === 'conflicts'
  return (
    <Group title={t('settings.group.sync')}>
      {signedIn && (
        <div className="flex flex-wrap items-center gap-3 border-b border-line-soft px-4 py-3.5 sm:px-5">
          <span
            className={cn(
              'flex size-8 items-center justify-center rounded-full',
              warn
                ? 'bg-warn-tint text-amber'
                : ok
                  ? 'bg-ok-tint text-green'
                  : 'bg-pane text-ink-3',
            )}
          >
            {warn ? <TriangleAlert className="size-4" /> : <Check className="size-4" />}
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-[14px] font-medium">{statusLine(view, since, t)}</span>
            <span className="text-[12.5px] text-ink-3">
              {[
                t('home.cards', { count: cards ?? 0 }),
                t('topics.countTopics', { count: topics?.length ?? 0 }),
              ].join(' · ')}
            </span>
            {view.reason && <span className="text-[12px] text-ink-4">{view.reason}</span>}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={view.state === 'syncing'}
            onClick={() => void sync.syncNow({ asked: true })}
          >
            <RefreshCw className={cn(view.state === 'syncing' && 'animate-spin')} />
            {t('sync.now')}
          </Button>
        </div>
      )}
      <Row label={t('setting.sync.auto')} description={t('settings.autoBody')} htmlFor="sync-auto">
        <Switch id="sync-auto" checked={auto ?? true} onCheckedChange={setAuto} />
      </Row>
      <Row
        label={t('setting.sync.media')}
        description={t('settings.mediaBody')}
        htmlFor="sync-media"
      >
        <Switch id="sync-media" checked={media ?? true} onCheckedChange={setMedia} />
      </Row>
      {signedIn && <StorageRow syncedAt={view.lastSyncedAt} />}
      <Row
        label={t('setting.sync.autoRebase')}
        description={t('settings.rebaseBody')}
        htmlFor="sync-rebase"
      >
        <Switch id="sync-rebase" checked={rebase ?? true} onCheckedChange={setRebase} />
      </Row>
    </Group>
  )
}

function DevicesGroup() {
  const t = useT()
  const format = useFormat()
  const device = useDevice()
  const minute = useMinute()
  const [devices, setDevices] = useState<
    { deviceId: string; name: string; platform: string; lastSyncAt: number | null }[] | null
  >(null)
  const [failed, setFailed] = useState(false)
  const [removing, setRemoving] = useState<{ deviceId: string; name: string } | null>(null)
  const load = () =>
    device.bus
      .query('device.list')
      .then((list) => {
        setDevices(list)
        setFailed(false)
      })
      .catch(() => setFailed(true))
  useEffect(() => {
    void load()
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- once, and after a removal
  }, [])
  return (
    <Group
      title={t('settings.group.devices')}
      {...(devices ? { caption: t('settings.devicesCount', { count: devices.length }) } : {})}
    >
      {failed && <p className="px-5 py-4 text-[13px] text-ink-4">{t('settings.devicesOffline')}</p>}
      {devices?.map((other) => {
        const here = other.deviceId === device.deviceId
        const Icon = /ios|android|phone/i.test(other.platform) ? Smartphone : Laptop
        return (
          <div
            key={other.deviceId}
            className="flex items-center gap-3 border-b border-line-soft px-4 py-3 last:border-b-0 sm:px-5"
          >
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-pane text-ink-3">
              <Icon className="size-4" />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="flex items-center gap-2 text-[14px] font-medium">
                <span dir="auto" className="truncate">
                  {other.name}
                </span>
                {here && (
                  <span className="rounded bg-brand-soft px-1.5 py-0.5 text-[10.5px] font-semibold tracking-[0.04em] text-brand-text uppercase">
                    {t('settings.thisDevice')}
                  </span>
                )}
              </span>
              <span className="text-[12.5px] text-ink-3">
                {[
                  other.platform,
                  here
                    ? t('settings.activeNow')
                    : other.lastSyncAt === null
                      ? t('settings.neverSynced')
                      : format.ago(other.lastSyncAt, minute * 60_000),
                ].join(' · ')}
              </span>
            </span>
            {!here && (
              <Button variant="ghost" size="sm" onClick={() => setRemoving(other)}>
                {t('settings.remove')}
              </Button>
            )}
          </div>
        )
      })}
      <AlertDialog open={removing !== null} onOpenChange={(open) => !open && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('settings.removeDeviceTitle', { device: removing?.name ?? '' })}
            </AlertDialogTitle>
            <AlertDialogDescription>{t('settings.removeDeviceBody')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('dialog.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red text-white hover:bg-red/90"
              onClick={() => {
                if (!removing) return
                device.bus
                  .execute('device.remove', { deviceId: removing.deviceId }, { confirmed: true })
                  .then(load)
                  .catch((error: unknown) => reportFailure(t, error))
              }}
            >
              {t('settings.remove')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Group>
  )
}

function TroubleshootingGroup() {
  const t = useT()
  const sync = useSync()
  const view = useSyncView(sync)
  const drastic = useDrastic(() => toast(t('settings.done')))
  return (
    <Group title={t('settings.group.troubleshooting')} caption={t('settings.troubleshootingBody')}>
      <Row
        label={t('confirm.discardTitle')}
        description={t('settings.discardBody', { count: view.pending })}
      >
        <Button
          variant="outline"
          size="sm"
          className="border-red/40 text-red hover:bg-red/5"
          disabled={view.pending === 0}
          onClick={() => drastic.ask('discard')}
        >
          {t('settings.discard', { count: view.pending })}
        </Button>
      </Row>
      <Row label={t('confirm.overwriteTitle')} description={t('settings.overwriteBody')}>
        <Button
          variant="outline"
          size="sm"
          className="border-red/40 text-red hover:bg-red/5"
          onClick={() => drastic.ask('overwrite')}
        >
          {t('settings.overwrite')}
        </Button>
      </Row>
      {drastic.dialog}
    </Group>
  )
}

/**
 * Deleting the account, confirmed by typing `delete` and a fresh sign-in. This device then signs
 * out and keeps its copy of the library, to use without an account.
 */
function DangerZone() {
  const t = useT()
  const device = useDevice()
  const sync = useSync()
  const fresh = useFreshSignIn()
  const [asking, setAsking] = useState(false)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const word = 'delete'
  const remove = async () => {
    setBusy(true)
    try {
      const done = await fresh.run(async () => {
        await device.bus.execute('account.delete', undefined, { confirmed: true })
        return true
      })
      if (!done) return
      setAsking(false)
      await device.bus.execute('account.signOut', undefined, { confirmed: true }).catch(() => {})
      await sync.accountChanged()
      toast(t('settings.accountDeleted'))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Group title={t('settings.group.danger')} tone="danger">
      <Row label={t('settings.deleteAccount')} description={t('settings.deleteAccountBody')}>
        <Button
          variant="outline"
          size="sm"
          className="border-red/40 text-red hover:bg-red/5"
          onClick={() => {
            setTyped('')
            setAsking(true)
          }}
        >
          {t('settings.deleteAccountAction')}
        </Button>
      </Row>
      <Dialog open={asking} onOpenChange={(open) => !busy && setAsking(open)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('settings.deleteAccountTitle')}</DialogTitle>
            <DialogDescription>{t('settings.deleteAccountConfirm', { word })}</DialogDescription>
          </DialogHeader>
          <Input dir="ltr" value={typed} onChange={(event) => setTyped(event.target.value)} />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setAsking(false)}>
              {t('dialog.cancel')}
            </Button>
            <Button
              variant="destructive"
              disabled={typed.trim() !== word || busy}
              onClick={() => void remove()}
            >
              {t('settings.deleteAccount')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {fresh.dialog}
    </Group>
  )
}
