import type { LibraryVersion } from '@keiko/commands'
import { Button } from '@keiko/ui-web/components/button'
import { toast } from '@keiko/ui-web/components/sonner'
import { useState } from 'react'
import { SettingRow } from '@/shared/ui/SettingRow'
import { TypedConfirm } from '@/shared/ui/dialogs/TypedConfirm'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useAsync } from '@/shared/hooks/read/useAsync'
import { useSync } from '@/shared/hooks/sync/useSync'

const versionReasons = {
  download: 'settings.versionDownload',
  file: 'settings.versionFile',
  version: 'settings.versionRestore',
} as const

export function VersionsRow({ signedIn }: { signedIn: boolean }) {
  const t = useT()
  const format = useFormat()
  const { bus } = useDevice()
  const sync = useSync()
  const [restoring, setRestoring] = useState<LibraryVersion | null>(null)
  // Read again after a restore, which keeps the library it replaced as a version.
  const [restores, setRestores] = useState(0)
  const list = useAsync(() => bus.query('library.version.list'), [restores])
  const when = (at: number) => format.date(at, { dateStyle: 'medium', timeStyle: 'short' })
  return (
    <SettingRow
      stacked
      label={t('settings.versions')}
      description={t(signedIn ? 'settings.versionsBodyAccount' : 'settings.versionsBody')}
    >
      <div className="flex w-full flex-col">
        {list && list.length === 0 && (
          <span className="text-ui text-ink-4">{t('settings.versionsNone')}</span>
        )}
        {list?.map((version) => (
          <div
            key={version.id}
            className="flex items-center gap-3 border-t border-line-soft py-2.5 first:border-t-0"
          >
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-body">{when(version.at)}</span>
              <span className="text-meta text-ink-4">
                {t(version.reason ? versionReasons[version.reason] : 'settings.versionUnknown')}
              </span>
            </span>
            <Button variant="dangerOutline" size="sm" onClick={() => setRestoring(version)}>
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
    </SettingRow>
  )
}
