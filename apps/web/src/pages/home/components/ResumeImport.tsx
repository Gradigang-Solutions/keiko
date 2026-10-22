import { Button } from '@keiko/ui-web/components/button'
import { Confirm } from '@/shared/ui/dialogs/Confirm'
import { useState } from 'react'
import { useDevice } from '@/shared/lib/device/DeviceContext'
import { reportFailure, useRun } from '@/shared/lib/device/errors'
import { useT } from '@/shared/hooks/i18n/useT'
import { useAsync } from '@/shared/hooks/read/useAsync'
import { useQuery } from '@/shared/hooks/read/useQuery'
import { Banner } from './Banner'
import { useAbortImport } from '@/features/importExport'
import { metaLine } from '@/shared/lib/metaLine'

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
    <Banner
      title={t('home.importTitle')}
      detailTruncate
      detail={metaLine([
        unfinished.name,
        t('settings.importProgress', {
          done: unfinished.done.notes,
          total: unfinished.totals.notes,
        }),
        here ? null : t('settings.importElsewhere'),
      ])}
    >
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
    </Banner>
  )
}
