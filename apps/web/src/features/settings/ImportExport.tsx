import type { BackupInfo } from '@keiko/commands'
import { Button } from '@keiko/ui-web/components/button'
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
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@keiko/ui-web/components/select'
import { Progress } from '@keiko/ui-web/components/progress'
import { toast } from '@keiko/ui-web/components/sonner'
import { Switch } from '@keiko/ui-web/components/switch'
import { cn } from 'cn'
import { ChevronRight, FileArchive, LoaderCircle } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useFormat } from '@/lib/format'
import { ANKI_TYPES, handImportFile, useAbortImport } from '@/features/import'
import { useT } from '@/lib/language'
import { useAsync, useQuery } from '@/lib/read'
import { useSync } from '@/lib/syncContext'
import { Group, Row, Segmented, SettingsPage } from './rows'
import { DropZone } from '@/components/DropZone'
import { useDeckOptions } from '@/components/DeckSelect'
import { saveFile } from '@/lib/files'
import { useOpenLibrary } from '@/lib/openLibrary'
import { reloadIntoSplash } from '@/lib/splash'
import { TypedConfirm } from '@/components/TypedConfirm'

/**
 * Import & export (08h): the Anki import with its recent imports (Resume, Abort; a finished one
 * opens its report),
 * export (an Anki package or CSV, of everything, a deck or a topic), the library file, and the
 * server's backups.
 */
export function ImportExportSettings() {
  const t = useT()
  const account = useQuery('account.get', undefined)
  return (
    <SettingsPage title={t('settings.data')}>
      <ImportGroup />
      <ExportGroup />
      {account !== undefined && (
        <>
          <BackupsGroup signedIn={Boolean(account?.userId)} />
          <DangerZone signedIn={Boolean(account?.userId)} />
        </>
      )}
    </SettingsPage>
  )
}

/** How many imports that ended (finished or aborted) Recent imports lists. */
const RECENT_IMPORTS = 5

function ImportGroup() {
  const t = useT()
  const format = useFormat()
  const { bus, files } = useDevice()
  // Running ones always (to resume or abort), then the last few that ended.
  const all = useQuery('import.list', undefined)
  const imports = all && [
    ...all.filter((row) => row.status === 'running'),
    ...all.filter((row) => row.status !== 'running').slice(0, RECENT_IMPORTS),
  ]
  const { busy, abort } = useAbortImport()
  const [aborting, setAborting] = useState<{ id: string; name: string } | null>(null)
  // Which packages are on this device: one started elsewhere resumes there.
  const here = useAsync(async () => {
    const found = new Set<string>()
    for (const row of imports ?? []) if (await files.blobs.has(row.blobId)) found.add(row.blobId)
    return found
  }, [JSON.stringify((imports ?? []).map((row) => row.blobId))])
  return (
    <Group title={t('settings.group.import')} caption={t('settings.importBody')}>
      <div className="p-3">
        <DropZone
          title={t('import.drop')}
          detail={t('import.dropDetail')}
          accept={ANKI_TYPES}
          multiple={false}
          onFiles={(chosen) => {
            if (!chosen[0]) return
            handImportFile(chosen[0])
            void bus.execute('ui.import.open').catch(console.error)
          }}
        />
      </div>
      {imports && imports.length > 0 && (
        <>
          <div className="border-t border-line-soft px-5 pt-3 pb-1 text-[11.5px] font-medium tracking-[0.04em] text-ink-4 uppercase">
            {t('settings.recentImports')}
          </div>
          {imports.map((row) => {
            const onDevice = here?.has(row.blobId) ?? false
            const unfinished = row.status === 'running'
            const finished = row.status === 'finished'
            const rowClass =
              'flex w-full flex-wrap items-center gap-3 border-b border-line-soft px-4 py-3 text-start last:border-b-0 sm:px-5'
            const about = (
              <>
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-pane text-ink-3">
                  <FileArchive className="size-4" />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span dir="auto" className="truncate font-mono text-[13px]">
                    {row.name}
                  </span>
                  <span className="text-[12.5px] text-ink-3">
                    {[
                      format.date(row.startedAt, { day: 'numeric', month: 'short' }),
                      t('home.cards', { count: row.totals.cards }),
                      unfinished
                        ? t('settings.importProgress', {
                            done: row.done.notes,
                            total: row.totals.notes,
                          })
                        : null,
                      unfinished && !onDevice ? t('settings.importElsewhere') : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
              </>
            )
            // A finished import opens its report.
            if (finished) {
              return (
                <button
                  key={row.id}
                  type="button"
                  className={cn(rowClass, 'hover:bg-pane')}
                  onClick={() =>
                    void bus.execute('ui.import.open', { importId: row.id }).catch(console.error)
                  }
                >
                  {about}
                  <ChevronRight className="size-4 shrink-0 text-muted rtl:-scale-x-100" />
                </button>
              )
            }
            return (
              <div key={row.id} className={rowClass}>
                {about}
                {unfinished ? (
                  <span className="flex gap-2">
                    {onDevice && (
                      <Button
                        size="sm"
                        onClick={() =>
                          void bus
                            .execute('ui.import.open', { importId: row.id })
                            .catch(console.error)
                        }
                      >
                        {t('settings.resume')}
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy === row.id}
                      onClick={() => setAborting({ id: row.id, name: row.name })}
                    >
                      {t('settings.abort')}
                    </Button>
                  </span>
                ) : (
                  <span className="text-[12.5px] text-ink-4">{t('settings.aborted')}</span>
                )}
              </div>
            )
          })}
        </>
      )}
      <AlertDialog open={aborting !== null} onOpenChange={(open) => !open && setAborting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('settings.abortTitle', { name: aborting?.name ?? '' })}
            </AlertDialogTitle>
            <AlertDialogDescription>{t('settings.abortBody')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('dialog.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red text-white hover:bg-red/90"
              onClick={() => {
                if (!aborting) return
                abort(aborting.id).catch((error: unknown) => reportFailure(t, error))
              }}
            >
              {t('settings.abort')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Group>
  )
}

/** The server's backups: Back up now, and each one's Restore and Delete. */
/** What `export.run` takes as its scope, as the select's value: `all`, `deck:<id>`, `topic:<id>`. */
function scopeOf(value: string) {
  const [kind, id] = value.split(':') as [string, string]
  return kind === 'deck'
    ? ({ kind: 'deck', deckId: id } as const)
    : kind === 'topic'
      ? ({ kind: 'topic', topicId: id } as const)
      : ({ kind: 'all' } as const)
}

/**
 * Export (08h): a Keiko library file (the whole library, its files unless left out: storage.md
 * §7), or an Anki package or CSV of everything, a deck or a topic, with the review history or not;
 * then the download.
 */
function ExportGroup() {
  const t = useT()
  const format = useFormat()
  const { bus, exports } = useDevice()
  const decks = useDeckOptions()
  const topics = useQuery('topic.list', { sort: 'name' })
  const [what, setWhat] = useState('all')
  const [kind, setKind] = useState<'keiko' | 'apkg' | 'csv'>('keiko')
  const [history, setHistory] = useState(true)
  const [media, setMedia] = useState(true)
  const [busy, setBusy] = useState(false)
  const run = async () => {
    setBusy(true)
    try {
      if (kind === 'keiko') {
        const file = await bus.execute('library.export', { media })
        await saveFile(exports, file)
        toast.success(t('settings.libraryExported', { name: file.name }))
      } else {
        const file = await bus.execute('export.run', {
          scope: scopeOf(what),
          format: kind,
          history,
        })
        await saveFile(exports, file)
        toast.success(t('settings.exported', { name: file.name, notes: format.number(file.notes) }))
      }
    } catch (error) {
      reportFailure(t, error)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Group title={t('settings.group.export')}>
      <Row
        label={t('settings.exportFormat')}
        description={t(kind === 'keiko' ? 'settings.libraryFileBody' : 'settings.exportFormatBody')}
      >
        <Segmented
          label={t('settings.exportFormat')}
          value={kind}
          options={[
            { value: 'keiko', label: '.keiko' },
            { value: 'apkg', label: '.apkg' },
            { value: 'csv', label: 'CSV' },
          ]}
          onChange={setKind}
        />
      </Row>
      {kind !== 'keiko' && (
        <Row label={t('settings.exportWhat')}>
          <Select value={what} onValueChange={setWhat}>
            <SelectTrigger className="w-56" aria-label={t('settings.exportWhat')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('settings.exportEverything')}</SelectItem>
              {decks && decks.length > 0 && (
                <SelectGroup>
                  <SelectLabel>{t('settings.exportDecks')}</SelectLabel>
                  {decks.map((deck) => (
                    <SelectItem key={deck.id} value={`deck:${deck.id}`}>
                      <span dir="auto">{deck.path}</span>
                    </SelectItem>
                  ))}
                </SelectGroup>
              )}
              {topics && topics.length > 0 && (
                <SelectGroup>
                  <SelectLabel>{t('settings.exportTopics')}</SelectLabel>
                  {topics.map((topic) => (
                    <SelectItem key={topic.id} value={`topic:${topic.id}`}>
                      <span dir="auto" className="font-mono text-[12.5px]">
                        {topic.path}
                      </span>
                    </SelectItem>
                  ))}
                </SelectGroup>
              )}
            </SelectContent>
          </Select>
        </Row>
      )}
      {kind === 'keiko' && (
        <Row
          label={t('settings.libraryMedia')}
          description={t('settings.libraryMediaBody')}
          htmlFor="library-media"
        >
          <Switch id="library-media" checked={media} onCheckedChange={setMedia} />
        </Row>
      )}
      {kind === 'apkg' && (
        <Row
          label={t('settings.exportHistory')}
          description={t('settings.exportHistoryBody')}
          htmlFor="export-history"
        >
          <Switch id="export-history" checked={history} onCheckedChange={setHistory} />
        </Row>
      )}
      <div className="flex justify-end px-4 py-3 sm:px-5">
        <Button disabled={busy} onClick={() => void run()}>
          {busy && <LoaderCircle className="animate-spin" />}
          {t(busy ? 'settings.exporting' : 'settings.exportRun')}
        </Button>
      </div>
    </Group>
  )
}

/** A danger zone button: outlined in red, as Sync & account's. */
const dangerButton = 'border-red/40 text-red hover:bg-red/5'

/**
 * What can't be taken back: replacing the library with a file, deleting deleted items for good,
 * and for a library without an account, removing it from this browser. Apart from the rest, in
 * red, as Sync & account's danger zone.
 */
function DangerZone({ signedIn }: { signedIn: boolean }) {
  const t = useT()
  const library = useOpenLibrary()
  return (
    <Group title={t('settings.group.danger')} tone="danger">
      <ReplaceLibraryRow signedIn={signedIn} />
      <CleanUpRow />
      {!signedIn && library.accountId === null && <RemoveLibraryRow />}
    </Group>
  )
}

/**
 * Removes a library without an account from this browser (typed confirmation): the app opens the
 * library opened last, or a new one, and its databases and files are deleted as it starts.
 */
function RemoveLibraryRow() {
  const t = useT()
  const device = useDevice()
  const [asking, setAsking] = useState(false)
  return (
    <Row label={t('settings.libraryRemove')} description={t('settings.libraryRemoveBody')}>
      <Button variant="outline" size="sm" className={dangerButton} onClick={() => setAsking(true)}>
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
    </Row>
  )
}

/**
 * Replaces the library with a library file (typed confirmation; an account's on the server too,
 * the replaced one kept as a backup).
 */
function ReplaceLibraryRow({ signedIn }: { signedIn: boolean }) {
  const t = useT()
  const { bus, libraryFiles } = useDevice()
  const sync = useSync()
  const [busy, setBusy] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const pick = async (file: File) => {
    setBusy(true)
    try {
      setPicked(await libraryFiles.pick(file))
    } catch (error) {
      reportFailure(t, error)
    } finally {
      setBusy(false)
    }
  }
  const replace = async () => {
    if (!picked) return
    try {
      const { replaced } = await bus.execute(
        'library.import',
        { blobId: picked, confirmation: 'replace', account: signedIn },
        { confirmed: true },
      )
      void libraryFiles.drop(picked)
      setPicked(null)
      toast.success(t(replaced ? 'settings.libraryImported' : 'settings.libraryUnchanged'))
      if (signedIn) await sync.refresh()
    } catch (error) {
      reportFailure(t, error)
    }
  }
  return (
    <Row
      label={t('settings.libraryReplace')}
      description={t(
        signedIn ? 'settings.libraryReplaceBodyAccount' : 'settings.libraryReplaceBody',
      )}
    >
      <input
        ref={input}
        type="file"
        accept=".keiko"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) void pick(file)
        }}
      />
      <Button
        variant="outline"
        size="sm"
        className={dangerButton}
        disabled={busy}
        onClick={() => input.current?.click()}
      >
        {t('settings.libraryImport')}
      </Button>
      {picked && (
        <TypedConfirm
          word="replace"
          title="confirm.replaceTitle"
          action="confirm.replaceAction"
          body={signedIn ? 'confirm.replaceBodyAccount' : 'confirm.replaceBody'}
          onConfirm={replace}
          onCancel={() => {
            void libraryFiles.drop(picked)
            setPicked(null)
          }}
        />
      )}
    </Row>
  )
}

/**
 * Deleted cards, notes and decks keep their history (stats count it); this deletes them for good,
 * with that history and the media nothing uses any more (`library.deleted.purge`).
 */
function CleanUpRow() {
  const t = useT()
  const { bus } = useDevice()
  const format = useFormat()
  const [asking, setAsking] = useState(false)
  // Under way: how far its recalculation is (0 to 1), null until it reports.
  const [running, setRunning] = useState<{ share: number | null } | null>(null)
  const purge = async () => {
    setRunning({ share: null })
    try {
      const gone = await bus.execute('library.deleted.purge', undefined, {
        confirmed: true,
        onProgress: ({ done, total }) => setRunning({ share: total ? done / total : null }),
      })
      const nothing = Object.values(gone).every((count) => count === 0)
      toast.success(
        nothing
          ? t('settings.cleanUpNothing')
          : t('settings.cleanedUp', {
              cards: format.number(gone.cards),
              reviews: format.number(gone.reviews),
              media: format.number(gone.media),
            }),
      )
    } catch (error) {
      reportFailure(t, error)
    } finally {
      setRunning(null)
      setAsking(false)
    }
  }
  return (
    <Row label={t('settings.cleanUp')} description={t('settings.cleanUpBody')}>
      <Button variant="outline" size="sm" className={dangerButton} onClick={() => setAsking(true)}>
        {t('settings.cleanUpAction')}
      </Button>
      <AlertDialog open={asking} onOpenChange={(on) => !on && !running && setAsking(false)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('settings.cleanUpTitle')}</AlertDialogTitle>
            <AlertDialogDescription>{t('settings.cleanUpConfirm')}</AlertDialogDescription>
          </AlertDialogHeader>
          {running && <Progress value={running.share === null ? null : running.share * 100} />}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={running !== null}>{t('dialog.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              disabled={running !== null}
              className="bg-red text-white hover:bg-red/90"
              onClick={(event) => {
                // The dialog stays, with its progress, until it's done.
                event.preventDefault()
                void purge()
              }}
            >
              {t('settings.cleanUp')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Row>
  )
}

/**
 * The server's backups: Back up now, Restore and Delete. "Backed up" comes from the app, which
 * says so wherever a backup starts (here, the palette).
 */
function BackupsGroup({ signedIn }: { signedIn: boolean }) {
  const t = useT()
  const format = useFormat()
  const { bus } = useDevice()
  const sync = useSync()
  const [backups, setBackups] = useState<BackupInfo[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState<{
    kind: 'restore' | 'delete'
    id: string
    at: number
  } | null>(null)
  const load = useCallback(() => {
    if (!signedIn) return
    bus
      .query('backup.list')
      .then((list) => {
        setBackups(list)
        setFailed(false)
      })
      .catch(() => setFailed(true))
  }, [bus, signedIn])
  useEffect(load, [load])

  const act = async (run: () => Promise<unknown>, done?: string) => {
    setBusy(true)
    try {
      await run()
      if (done) toast(done)
      load()
    } catch (error) {
      reportFailure(t, error)
    } finally {
      setBusy(false)
    }
  }
  const when = (at: number) => format.date(at, { dateStyle: 'medium', timeStyle: 'short' })
  /** What a backup holds: one made with Back up now, or the library a restore or upload replaced. */
  const label = ({ kind, note }: BackupInfo) =>
    kind !== 'replaced'
      ? t('settings.backupManual')
      : note?.kind === 'restore'
        ? t('settings.backupBeforeRestore', { when: when(note.backupAt) })
        : note?.kind === 'upload'
          ? note.device
            ? t('settings.backupBeforeOverwrite', { device: note.device })
            : t('settings.backupBeforeOverwriteUnknown')
          : t('settings.backupReplaced')

  return (
    <Group title={t('settings.group.backups')} caption={t('settings.backupsBody')}>
      {!signedIn ? (
        <p className="px-5 py-4 text-[13px] text-ink-4">{t('settings.backupsSignedOut')}</p>
      ) : (
        <>
          <Row
            label={t('settings.backUpNow')}
            description={t('settings.backupsCount', { count: backups?.length ?? 0 })}
          >
            <Button
              size="sm"
              disabled={busy}
              onClick={() => void act(() => bus.execute('backup.create'))}
            >
              {t('settings.backUpNow')}
            </Button>
          </Row>
          {failed && (
            <p className="px-5 py-4 text-[13px] text-ink-4">{t('settings.backupsOffline')}</p>
          )}
          <div className="sm:max-h-[496px] sm:overflow-y-auto">
            {backups?.map((backup) => (
              <div
                key={backup.id}
                className="flex flex-wrap items-center gap-3 border-b border-line-soft px-4 py-3 last:border-b-0 sm:px-5"
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-[14px]">{when(backup.createdAt)}</span>
                  <span className="text-[12.5px] text-ink-4">{label(backup)}</span>
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() =>
                    setAsking({ kind: 'restore', id: backup.id, at: backup.createdAt })
                  }
                >
                  {t('settings.restore')}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-red"
                  disabled={busy}
                  onClick={() => setAsking({ kind: 'delete', id: backup.id, at: backup.createdAt })}
                >
                  {t('settings.delete')}
                </Button>
              </div>
            ))}
          </div>
        </>
      )}
      <AlertDialog open={asking !== null} onOpenChange={(open) => !open && setAsking(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {asking?.kind === 'restore'
                ? t('settings.restoreTitle', { when: asking ? when(asking.at) : '' })
                : t('settings.deleteBackupTitle', { when: asking ? when(asking.at) : '' })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {asking?.kind === 'restore'
                ? t('settings.restoreBody')
                : t('settings.deleteBackupBody')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('dialog.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red text-white hover:bg-red/90"
              onClick={() => {
                if (!asking) return
                const { kind, id } = asking
                void act(async () => {
                  if (kind === 'delete') {
                    await bus.execute('backup.delete', { backupId: id }, { confirmed: true })
                    return
                  }
                  const { restored } = await bus.execute(
                    'backup.restore',
                    { backupId: id },
                    { confirmed: true },
                  )
                  // The library was at this backup already: nothing changed.
                  if (!restored) return toast(t('settings.alreadyRestored'))
                  toast(t('settings.restored'))
                  // The restore is a new epoch: this device sees it at its next sync.
                  void sync.syncNow()
                })
              }}
            >
              {asking?.kind === 'restore' ? t('settings.restore') : t('settings.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Group>
  )
}
