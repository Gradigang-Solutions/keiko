import { Button } from '@keiko/ui-web/components/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import { Confirm } from '@/components/Confirm'
import { Checkbox } from '@keiko/ui-web/components/checkbox'
import { Input } from '@keiko/ui-web/components/input'
import { toast } from '@keiko/ui-web/components/sonner'
import { cn } from '@keiko/ui-web/lib/utils'
import { Check, Laptop, LoaderCircle, RefreshCw, Smartphone, TriangleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import { SignInDialog, useFreshSignIn } from '@/features/account'
import { useDevice } from '@/lib/deviceContext'
import { messageOf, reportFailure, useBusy, useRun } from '@/lib/errors'
import { saveFile } from '@/lib/files'
import { libraryLabel } from '@/lib/libraries'
import { reloadLibrary, useOpenLibrary } from '@/lib/openLibrary'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'
import { useMinute, useQuery, settingDefault } from '@/lib/read'
import { useDrastic } from '@/features/sync'
import { statusLine, useSince } from '@/lib/sync/status'
import { useSyncView } from '@/lib/sync/view'
import { useSync } from '@/lib/sync/context'
import { reloadIntoSplash } from '@/lib/splash'
import { SettingsPage } from './rows'
import { SettingSwitch } from '@/components/settings/SettingSwitch'
import { useSetting } from '@/components/settings/useSetting'
import { IconTile } from '@/components/controls/IconTile'
import { Pill } from '@/components/controls/Pill'
import { EmptyNote } from '@/components/feedback/EmptyNote'
import { ItemRow } from '@/components/rows/ItemRow'
import { SettingsGroup } from '@/components/settings/SettingsGroup'
import { Row } from '@/components/SettingRow'
import { Avatar } from '@/components/Avatar'
import { WithWord, WORD_MARK } from '@/components/TypedConfirm'
import { useAccount } from '@/lib/account/useAccount'
import { useServiceQuery } from '@/lib/read/useServiceQuery'
import { metaLine } from '@/lib/i18n/metaLine'

export function SyncAccountSettings() {
  const t = useT()
  const { signedIn, known } = useAccount()
  const [signingIn, setSigningIn] = useState(false)
  return (
    <SettingsPage title={t('settings.sync')}>
      {known &&
        (signedIn ? (
          <AccountGroup />
        ) : (
          <SettingsGroup title={t('settings.group.account')}>
            <LibraryNameRow />
            <Row label={t('settings.signedOut')} description={t('settings.signedOutBody')}>
              <Button size="sm" onClick={() => setSigningIn(true)}>
                {t('signIn.title')}
              </Button>
            </Row>
          </SettingsGroup>
        ))}
      <SyncGroup signedIn={signedIn} />
      {signedIn && <DevicesGroup />}
      {signedIn && <TroubleshootingGroup />}
      {signedIn && <DangerZone />}
      <SignInDialog mode={signingIn ? 'signIn' : null} onClose={() => setSigningIn(false)} />
    </SettingsPage>
  )
}

function LibraryNameRow() {
  const t = useT()
  const device = useDevice()
  const phone = usePhone()
  const library = useOpenLibrary()
  const shown = libraryLabel(library, t('library.unnamed'))
  const [name, setName] = useState(shown)
  useEffect(() => setName(shown), [shown])
  if (library.accountId !== null) return null
  const save = async () => {
    const next = name.trim()
    if (!next || next === shown) return setName(shown)
    await device.registry.rename(library.id, next)
    await reloadLibrary(device)
  }
  return (
    <Row
      stacked={phone}
      label={t('settings.libraryName')}
      description={t('settings.libraryNameBody')}
      htmlFor="library-name"
    >
      <Input
        id="library-name"
        dir="auto"
        className={phone ? 'w-full' : 'w-56'}
        maxLength={60}
        value={name}
        onChange={(event) => setName(event.target.value)}
        onBlur={() => void save().catch((error: unknown) => reportFailure(t, error))}
        onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
      />
    </Row>
  )
}

function AccountGroup() {
  const t = useT()
  const device = useDevice()
  const run = useRun()
  const sync = useSync()
  const { account } = useAccount()
  if (!account?.userId) return null
  const name = account.name || device.library.profile?.name || ''
  const signOut = () =>
    void device.bus
      .execute('account.signOut', undefined, { confirmed: true })
      .then(() => sync.accountChanged())
      .catch((error: unknown) => reportFailure(t, error))
  const editProfile = () => run('ui.profileEditor.open')
  const newKey = () => run('ui.recoveryKey.replace')
  return (
    <SettingsGroup title={t('settings.group.account')}>
      <div className="flex flex-wrap items-center gap-4 border-b border-line-soft px-4 py-4 sm:px-5">
        <span className="scale-[1.6] p-2">
          <Avatar name={name} image={account.image} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span dir="auto" className="truncate text-lead font-semibold">
            {name}
          </span>
          {account.email && (
            <span dir="auto" className="truncate text-ui text-ink-3">
              {account.email}
            </span>
          )}
          <code dir="ltr" className="truncate text-start font-mono text-meta text-ink-4 select-all">
            {account.userId}
          </code>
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
    </SettingsGroup>
  )
}

function SyncGroup({ signedIn }: { signedIn: boolean }) {
  const t = useT()
  const format = useFormat()
  const sync = useSync()
  const view = useSyncView(sync)
  const since = useSince(view.lastSyncedAt)
  const cards = useQuery('card.count', { query: '' })
  const topics = useQuery('topic.paths.list', undefined)
  const [auto] = useSetting('sync.auto')
  const ok = view.state === 'idle' && view.phase === 'idle' && view.pending === 0
  const warn = view.state === 'blocked' || view.state === 'failed' || view.phase === 'replaced'
  return (
    <SettingsGroup
      title={t('settings.group.sync')}
      {...(signedIn ? {} : { caption: t('settings.syncNeedsAccount') })}
    >
      {signedIn && (
        <ItemRow
          icon={
            <IconTile
              shape="round"
              tone={warn ? 'warn' : ok ? 'ok' : 'muted'}
              icon={warn ? <TriangleAlert /> : <Check />}
            />
          }
          title={statusLine(view, since, t, format.number)}
          meta={
            <>
              {metaLine([
                t('home.cards', { count: cards ?? 0 }),
                t('topics.countTopics', { count: topics?.length ?? 0 }),
              ])}
              {view.reason && <span className="block text-meta text-ink-4">{view.reason}</span>}
            </>
          }
          end={
            <Button
              variant="outline"
              size="sm"
              disabled={view.state === 'syncing'}
              onClick={() => void sync.syncNow({ asked: true })}
            >
              <RefreshCw className={cn(view.state === 'syncing' && 'animate-spin')} />
              {t('sync.now')}
            </Button>
          }
        />
      )}
      <Row label={t('setting.sync.auto')} description={t('settings.autoBody')} htmlFor="sync-auto">
        <SettingSwitch id="sync-auto" setting="sync.auto" disabled={!signedIn} />
      </Row>
      {(auto ?? settingDefault('sync.auto')) && (
        <Row
          label={t('setting.sync.live')}
          description={t('settings.liveBody')}
          htmlFor="sync-live"
        >
          <SettingSwitch id="sync-live" setting="sync.live" disabled={!signedIn} />
        </Row>
      )}
      <Row
        label={t('setting.sync.media')}
        description={t('settings.mediaBody')}
        htmlFor="sync-media"
      >
        <SettingSwitch id="sync-media" setting="sync.media" disabled={!signedIn} />
      </Row>
    </SettingsGroup>
  )
}

function DevicesGroup() {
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

function TroubleshootingGroup() {
  const t = useT()
  const sync = useSync()
  const view = useSyncView(sync)
  const drastic = useDrastic(() => toast(t('settings.done')))
  return (
    <SettingsGroup
      title={t('settings.group.troubleshooting')}
      caption={t('settings.troubleshootingBody')}
    >
      <Row
        label={t('confirm.discardTitle')}
        description={t('settings.discardBody', { count: view.pending })}
      >
        <Button
          variant="dangerOutline"
          size="sm"
          disabled={view.pending === 0}
          onClick={() => drastic.ask('discard')}
        >
          {t('settings.discard', { count: view.pending })}
        </Button>
      </Row>
      <Row label={t('confirm.overwriteTitle')} description={t('settings.overwriteBody')}>
        <Button variant="dangerOutline" size="sm" onClick={() => drastic.ask('overwrite')}>
          {t('settings.overwrite')}
        </Button>
      </Row>
      {drastic.dialog}
    </SettingsGroup>
  )
}

function DangerZone() {
  const t = useT()
  const device = useDevice()
  const sync = useSync()
  const fresh = useFreshSignIn()
  const [asking, setAsking] = useState(false)
  const [typed, setTyped] = useState('')
  const [keep, setKeep] = useState(true)
  const [busy, during] = useBusy()
  const [exporting, setExporting] = useState(false)
  const word = 'delete'
  const exportLibrary = async () => {
    setExporting(true)
    try {
      const file = await device.bus.execute('library.export', { media: true })
      await saveFile(device.exports, file)
      toast.success(t('settings.libraryExported', { name: file.name }))
    } catch (error) {
      reportFailure(t, error)
    } finally {
      setExporting(false)
    }
  }
  const remove = () =>
    during(
      async () => {
        const done = await fresh.run(async () => {
          await device.bus.execute('account.delete', undefined, { confirmed: true })
          return true
        })
        if (!done) return
        await device.bus.execute('account.signOut', undefined, { confirmed: true }).catch(() => {})
        if (!keep) {
          await device.registry.remove(device.library.id)
          reloadIntoSplash()
          return
        }
        await device.bus.execute('library.detach')
        await device.registry.detach(device.library.id)
        await reloadLibrary(device)
        setAsking(false)
        await sync.accountChanged()
        toast(t('settings.accountDeleted'))
      },
      (error) => toast.error(messageOf(error)),
    )
  return (
    <SettingsGroup title={t('settings.group.danger')} tone="danger">
      <Row label={t('settings.deleteAccount')} description={t('settings.deleteAccountBody')}>
        <Button
          variant="dangerOutline"
          size="sm"
          onClick={() => {
            setTyped('')
            setKeep(true)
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
            <DialogDescription>
              <WithWord
                text={t('settings.deleteAccountConfirm', { word: WORD_MARK })}
                word={word}
              />
            </DialogDescription>
          </DialogHeader>
          <label className="flex items-start gap-2.5 text-body">
            <Checkbox
              className="mt-0.5"
              checked={keep}
              onCheckedChange={(state) => setKeep(state === true)}
            />
            <span className="flex flex-col gap-0.5">
              {t('settings.deleteAccountKeep')}
              <span className="text-ui text-ink-3">{t('settings.deleteAccountKeepBody')}</span>
            </span>
          </label>
          {!keep && (
            <div className="flex flex-col items-start gap-2.5 rounded-lg border border-red/30 bg-red/5 px-3.5 py-3 text-ui text-ink-2">
              <span className="flex gap-2">
                <TriangleAlert className="mt-0.5 size-4 shrink-0 text-red" />
                {t('settings.deleteAccountWarning')}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={exporting}
                onClick={() => void exportLibrary()}
              >
                {exporting && <LoaderCircle className="animate-spin" />}
                {t(exporting ? 'settings.exporting' : 'settings.deleteAccountExport')}
              </Button>
            </div>
          )}
          <Input
            dir="ltr"
            placeholder={word}
            aria-label={word}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setAsking(false)}>
              {t('dialog.cancel')}
            </Button>
            <Button
              variant="destructive"
              disabled={typed.trim() !== word || busy || exporting}
              onClick={() => void remove()}
            >
              {t('settings.deleteAccount')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {fresh.dialog}
    </SettingsGroup>
  )
}
