import { useState } from 'react'
import { Confirm } from '@/shared/ui/dialogs/Confirm'
import { DropZone } from '@/shared/ui/forms/DropZone'
import { SettingsGroup } from '@/shared/ui/SettingsGroup'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure, useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { useAsync } from '@/shared/hooks/read/useAsync'
import { useQuery } from '@/shared/hooks/read/useQuery'
import { ANKI_TYPES, handImportFile } from '@/features/importExport'
import { useAbortImport } from '@/features/importExport'
import { ImportRow } from './ImportRow'

const RECENT_IMPORTS = 5

export function ImportGroup() {
  const t = useT()
  const run = useRun()
  const { imports, here } = useRecentImports()
  const { busy, abort } = useAbortImport()
  const [aborting, setAborting] = useState<{ id: string; name: string } | null>(null)
  return (
    <SettingsGroup title={t('settings.group.import')} caption={t('settings.importBody')}>
      <div className="p-3">
        <DropZone
          title={t('import.drop')}
          detail={t('import.dropDetail')}
          accept={ANKI_TYPES}
          multiple={false}
          onFiles={(chosen) => {
            if (!chosen[0]) return
            handImportFile(chosen[0])
            run('ui.import.open')
          }}
        />
      </div>
      {imports && imports.length > 0 && (
        <>
          <div className="border-t border-line-soft px-5 pt-3 pb-1 text-caption font-medium tracking-caps text-ink-4 uppercase">
            {t('settings.recentImports')}
          </div>
          {imports.map((row) => (
            <ImportRow
              key={row.id}
              row={row}
              onDevice={here?.has(row.blobId) ?? false}
              aborting={busy === row.id}
              onAbort={() => setAborting({ id: row.id, name: row.name })}
            />
          ))}
        </>
      )}
      <Confirm
        open={aborting !== null}
        onOpenChange={(open) => !open && setAborting(null)}
        title={t('settings.abortTitle', { name: aborting?.name ?? '' })}
        body={t('settings.abortBody')}
        action={t('settings.abort')}
        destructive
        onConfirm={() => {
          if (!aborting) return
          abort(aborting.id).catch((error: unknown) => reportFailure(t, error))
        }}
      />
    </SettingsGroup>
  )
}

function useRecentImports() {
  const { files } = useDevice()
  const all = useQuery('import.list', undefined)
  const imports = all && [
    ...all.filter((row) => row.status === 'running'),
    ...all.filter((row) => row.status !== 'running').slice(0, RECENT_IMPORTS),
  ]
  // One started elsewhere resumes there.
  const here = useAsync(async () => {
    const found = await Promise.all(
      (imports ?? []).map(async ({ blobId }) => ((await files.blobs.has(blobId)) ? [blobId] : [])),
    )
    return new Set(found.flat())
  }, [JSON.stringify((imports ?? []).map((row) => row.blobId))])
  return { imports, here }
}
