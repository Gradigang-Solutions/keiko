import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import { Progress } from '@keiko/ui-web/components/progress'
import { useT } from '@/lib/i18n/useT'
import type { LibraryOpener } from './useOpenLibraryFile'

/** The hidden `.keiko` file input and the progress dialog while the library opens. */
export function OpeningLibrary({ opener }: { opener: LibraryOpener }) {
  const t = useT()
  const { input, opening, open } = opener
  return (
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
  )
}
