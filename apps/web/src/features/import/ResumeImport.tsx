import { Button } from '@keiko/ui-web/components/button'
import { Confirm } from '@/components/Confirm'
import { useState } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure, useRun } from '@/lib/errors'
import { useT } from '@/lib/language'
import { useAsync, useQuery } from '@/lib/read'
import { useAbortImport } from './ImportDialog'

export function ResumeImport() {
  const t = useT()
  const run = useRun()
  const { files } = useDevice()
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
        <Button onClick={() => run('ui.import.open', { importId: unfinished.id })}>
          {t('settings.resume')}
        </Button>
      )}
      <Button variant="outline" disabled={busy !== null} onClick={() => setAsking(true)}>
        {t('settings.abort')}
      </Button>
      <Confirm
        open={asking}
        onOpenChange={setAsking}
        title={t('settings.abortTitle', { name: unfinished.name })}
        body={t('settings.abortBody')}
        action={t('settings.abort')}
        destructive
        onConfirm={() =>
          void abort(unfinished.id).catch((error: unknown) => reportFailure(t, error))
        }
      />
    </section>
  )
}
