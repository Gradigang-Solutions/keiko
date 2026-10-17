import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import { Progress } from '@keiko/ui-web/components/progress'
import { toast } from '@keiko/ui-web/components/sonner'
import { useRef, useState, type ReactNode } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useT } from '@/lib/language'
import { useQuery } from '@/lib/read'
import { useSync } from '@/lib/syncContext'

/**
 * Opens a Keiko library file on a library with nothing in it yet (How to start, the empty Home):
 * `choose` opens the file picker, then the library becomes the file's (`library.import`, an
 * account's on the server too), its progress in a dialog. Nothing is replaced, so no word is
 * typed, unlike Settings' Replace with a library file. `dialog` goes in the screen's markup.
 */
export function useOpenLibraryFile(onOpened?: () => void): {
  choose: () => void
  dialog: ReactNode
} {
  const t = useT()
  const { bus, libraryFiles } = useDevice()
  const sync = useSync()
  const account = useQuery('account.get', undefined)
  const input = useRef<HTMLInputElement>(null)
  // Under way: the file, and how far the import is (0 to 1; null while the file is read).
  const [opening, setOpening] = useState<{ name: string; share: number | null } | null>(null)

  const open = async (file: File) => {
    const signedIn = Boolean(account?.userId)
    setOpening({ name: file.name, share: null })
    let picked: string | null = null
    try {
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

  return {
    choose: () => input.current?.click(),
    dialog: (
      <>
        <input
          ref={input}
          type="file"
          accept=".keiko"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) void open(file)
          }}
        />
        <Dialog open={opening !== null}>
          <DialogContent showCloseButton={false} className="max-w-md">
            <DialogHeader>
              <DialogTitle>
                <span dir="auto">{t('libraryOpen.title', { name: opening?.name ?? '' })}</span>
              </DialogTitle>
              <DialogDescription>{t('libraryOpen.body')}</DialogDescription>
            </DialogHeader>
            <Progress value={(opening?.share ?? 0) * 100} />
          </DialogContent>
        </Dialog>
      </>
    ),
  }
}
