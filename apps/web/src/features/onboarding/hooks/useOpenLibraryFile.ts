import { toast } from '@keiko/ui-web/components/sonner'
import { useRef, useState, type RefObject } from 'react'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { useSync } from '@/shared/hooks/sync/useSync'
import { useAccount } from '@/features/account'

export interface LibraryOpener {
  input: RefObject<HTMLInputElement | null>
  opening: { name: string; share: number | null } | null
  open: (file: File) => Promise<void>
}

export function useOpenLibraryFile(onOpened?: () => void): {
  choose: () => void
  opener: LibraryOpener
} {
  const t = useT()
  const { bus, fileKind, libraryFiles } = useDevice()
  const sync = useSync()
  const { signedIn } = useAccount()
  const input = useRef<HTMLInputElement>(null)
  const [opening, setOpening] = useState<LibraryOpener['opening']>(null)

  const open = async (file: File) => {
    setOpening({ name: file.name, share: null })
    let picked: string | null = null
    try {
      if ((await fileKind(file)) !== 'library') {
        toast.error(t('settings.notLibrary'))
        return
      }
      picked = await libraryFiles.pick(file)
      await bus.execute(
        'library.import',
        { blobId: picked, confirmation: 'replace', account: signedIn },
        {
          confirmed: true,
          onProgress: ({ done, total }) =>
            setOpening({ name: file.name, share: total ? done / total : null }),
        },
      )
      toast.success(t('settings.libraryImported'))
      if (signedIn) await sync.refresh()
      onOpened?.()
    } catch (error) {
      reportFailure(t, error)
    } finally {
      if (picked) void libraryFiles.drop(picked)
      setOpening(null)
    }
  }

  return { choose: () => input.current?.click(), opener: { input, opening, open } }
}
