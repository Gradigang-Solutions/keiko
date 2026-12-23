import { Button } from '@keiko/ui-web/components/button'
import { toast } from '@keiko/ui-web/components/sonner'
import { useRef, useState } from 'react'
import { SettingRow } from '@/shared/ui/SettingRow'
import { TypedConfirm } from '@/shared/ui/dialogs/TypedConfirm'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure, useBusy } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { useSync } from '@/shared/hooks/sync/useSync'

export function ReplaceLibraryRow({ signedIn }: { signedIn: boolean }) {
  const t = useT()
  const { bus, fileKind, libraryFiles } = useDevice()
  const sync = useSync()
  const [busy, during] = useBusy()
  const [picked, setPicked] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const pick = (file: File) =>
    during(async () => {
      if ((await fileKind(file)) === 'library') setPicked(await libraryFiles.pick(file))
      else toast.error(t('settings.notLibrary'))
    })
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
    <SettingRow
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
        variant="dangerOutline"
        size="sm"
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
    </SettingRow>
  )
}
