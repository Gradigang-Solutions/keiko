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
import { useState } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useT } from '@/lib/language'
import { useAsync, useQuery } from '@/lib/read'
import { useAbortImport } from './ImportDialog'

/**
 * Home's Resume import card (01): an import cancelled or interrupted, with its progress, Resume
 * (where its file is on this device) and Abort.
 */
export function ResumeImport() {
  const t = useT()
  const { bus, files } = useDevice()
  const imports = useQuery('import.list', undefined)
  const unfinished = imports?.find((row) => row.status === 'running')
  const here = useAsync(
    async () => (unfinished ? files.blobs.has(unfinished.blobId) : false),
    [unfinished?.blobId],
  )
  const { busy, abort } = useAbortImport()
  const [asking, setAsking] = useState(false)
  if (!unfinished) return null
  return (
    <section className="flex flex-wrap items-center gap-4 rounded-xl border border-line bg-surface px-6 py-4">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[14px] font-semibold">{t('home.importTitle')}</span>
        <span dir="auto" className="truncate text-[13px] text-ink-3">
          {[
            unfinished.name,
            t('settings.importProgress', {
              done: unfinished.done.notes,
              total: unfinished.totals.notes,
            }),
            here ? null : t('settings.importElsewhere'),
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </div>
      {here && (
        <Button
          onClick={() =>
            void bus.execute('ui.import.open', { importId: unfinished.id }).catch(console.error)
          }
        >
          {t('settings.resume')}
        </Button>
      )}
      <Button variant="outline" disabled={busy !== null} onClick={() => setAsking(true)}>
        {t('settings.abort')}
      </Button>
      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('settings.abortTitle', { name: unfinished.name })}
            </AlertDialogTitle>
            <AlertDialogDescription>{t('settings.abortBody')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('dialog.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red text-on-red hover:bg-red/90"
              onClick={() =>
                abort(unfinished.id).catch((error: unknown) => reportFailure(t, error))
              }
            >
              {t('settings.abort')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  )
}
