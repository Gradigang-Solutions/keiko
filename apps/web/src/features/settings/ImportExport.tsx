import type { LibraryVersion } from '@keiko/commands'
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
import { Progress } from '@keiko/ui-web/components/progress'
import { toast } from '@keiko/ui-web/components/sonner'
import { cn } from 'cn'
import { ChevronRight, FileArchive, LoaderCircle } from 'lucide-react'
import { useRef, useState } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useFormat } from '@/lib/format'
import { ANKI_TYPES, handImportFile, useAbortImport } from '@/features/import'
import { ExportForm } from '@/features/export'
import { useT } from '@/lib/language'
import { useAsync, useQuery } from '@/lib/read'
import { useSync } from '@/lib/syncContext'
import { Group, SettingsPage } from './rows'
import { Row } from '@/components/SettingRow'
import { DropZone } from '@/components/DropZone'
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
              className="bg-red text-on-red hover:bg-red/90"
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

/** Export (08h): the export form (`ExportForm`, the Export dialog's too) in its group. */
function ExportGroup() {
  const t = useT()
  return (
    <Group title={t('settings.group.export')}>
      <ExportForm
        id="settings-export"
        footer={(busy) => (
          <div className="flex justify-end px-4 py-3 sm:px-5">
            <Button type="submit" disabled={busy}>
              {busy && <LoaderCircle className="animate-spin" />}
              {t(busy ? 'settings.exporting' : 'settings.exportRun')}
            </Button>
          </div>
        )}
      />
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
      <VersionsRow signedIn={signedIn} />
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

/** What replaced the library an earlier version holds, as a line. */
const versionReasons = {
  download: 'settings.versionDownload',
  file: 'settings.versionFile',
  version: 'settings.versionRestore',
} as const

/**
 * The earlier versions this device kept of the library, a copy made each time it was replaced
 * (a download from the server, a library file, a restore): when, and what replaced it. Restoring
 * one makes it the library again, as a library file would (typed confirmation; an account's on
 * the server too, every device following), the library as it is kept first.
 */
function VersionsRow({ signedIn }: { signedIn: boolean }) {
  const t = useT()
  const format = useFormat()
  const { bus } = useDevice()
  const sync = useSync()
  const [restoring, setRestoring] = useState<LibraryVersion | null>(null)
  // Read again after a restore (which keeps the library it replaced as a version).
  const [restores, setRestores] = useState(0)
  const list = useAsync(() => bus.query('library.version.list'), [restores])
  const when = (at: number) => format.date(at, { dateStyle: 'medium', timeStyle: 'short' })
  return (
    <Row
      stacked
      label={t('settings.versions')}
      description={t(signedIn ? 'settings.versionsBodyAccount' : 'settings.versionsBody')}
    >
      <div className="flex w-full flex-col">
        {list && list.length === 0 && (
          <span className="text-[12.5px] text-ink-4">{t('settings.versionsNone')}</span>
        )}
        {list?.map((version) => (
          <div
            key={version.id}
            className="flex items-center gap-3 border-t border-line-soft py-2.5 first:border-t-0"
          >
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-[13.5px]">{when(version.at)}</span>
              <span className="text-[12px] text-ink-4">
                {t(version.reason ? versionReasons[version.reason] : 'settings.versionUnknown')}
              </span>
            </span>
            <Button
              variant="outline"
              size="sm"
              className={dangerButton}
              onClick={() => setRestoring(version)}
            >
              {t('settings.versionRestoreAction')}
            </Button>
          </div>
        ))}
      </div>
      {restoring && (
        <TypedConfirm
          word="replace"
          title="confirm.restoreTitle"
          action="confirm.restoreAction"
          body={signedIn ? 'confirm.restoreBodyAccount' : 'confirm.restoreBody'}
          values={{ when: when(restoring.at) }}
          onConfirm={async () => {
            try {
              await bus.execute(
                'library.version.restore',
                { versionId: restoring.id, confirmation: 'replace', account: signedIn },
                { confirmed: true },
              )
              setRestoring(null)
              setRestores((n) => n + 1)
              toast.success(t('settings.versionRestored'))
              if (signedIn) await sync.refresh()
            } catch (error) {
              reportFailure(t, error)
            }
          }}
          onCancel={() => setRestoring(null)}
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
              className="bg-red text-on-red hover:bg-red/90"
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
