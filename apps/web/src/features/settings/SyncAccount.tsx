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
import { useFreshSignIn } from '@/features/account/fresh'
import { showRecoveryKey } from '@/features/account/recoveryKey'
import { replaceRecoveryKey } from '@/lib/auth'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { useMinute, useQuery, useRead } from '@/lib/read'
import { Avatar, SignInDialog, statusLine, useSince } from '@/features/shell/AccountStatus'
import { useSync } from '@/features/sync/context'
import { useSyncView } from '@/features/sync/controller'
import { useDrastic } from '@/features/sync/screens'
import { Group, Row, SettingsPage, useSetting } from './rows'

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
  const fresh = useFreshSignIn()
  const account = useRead(({ local }) => local.get('account', 'device'), [])
  const [editing, setEditing] = useState(false)
  if (!account?.userId) return null
  const name = account.name || device.library.profile?.name || ''
  const signOut = () =>
    void device.bus
      .execute('account.signOut', undefined, { confirmed: true })
      .then(() => sync.accountChanged())
      .catch((error: unknown) => reportFailure(t, error))
  const newKey = () =>
    void fresh
      .run(replaceRecoveryKey)
      .then((key) => key && showRecoveryKey(key))
      .catch((error: unknown) =>
        toast.error(error instanceof Error ? error.message : String(error)),
      )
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
        <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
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
      <ProfileDialog name={name} open={editing} onClose={() => setEditing(false)} />
      {fresh.dialog}
    </Group>
  )
}

/** The account's name (`account.profile.update`), remembered for the account switcher too. */
function ProfileDialog({
  name: current,
  open,
  onClose,
}: {
  name: string
  open: boolean
  onClose: () => void
}) {
  const t = useT()
  const device = useDevice()
  const account = useRead(({ local }) => local.get('account', 'device'), [])
  const [name, setName] = useState(current)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (open) setName(current)
  }, [open, current])
  const save = async () => {
    if (!account?.userId || !name.trim()) return
    setBusy(true)
    try {
      await device.bus.execute('account.profile.update', { name: name.trim() })
      const profile = { name: name.trim(), email: account.email, image: account.image }
      await device.registry.setProfile(account.userId, profile)
      device.library.profile = profile
      onClose()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open={open} onOpenChange={(on) => !on && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{t('settings.editProfile')}</DialogTitle>
          <DialogDescription>{t('settings.editProfileBody')}</DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            void save()
          }}
        >
          <Input dir="auto" autoFocus value={name} onChange={(e) => setName(e.target.value)} />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              {t('dialog.cancel')}
            </Button>
            <Button type="submit" disabled={busy || !name.trim() || name.trim() === current}>
              {t('editor.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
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
            onClick={() => void sync.syncNow()}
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
