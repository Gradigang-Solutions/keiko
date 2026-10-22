import type { ReactNode } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import { cn } from '@keiko/ui-web/lib/utils'

const widths = { search: 'sm:max-w-[660px]', palette: 'sm:max-w-review' }

/** Full screen on phone, near the top on wide. `peek` fades it out to show the screen behind. */
export function LauncherDialog({
  open,
  onClose,
  phone,
  title,
  description,
  width,
  peek = false,
  onEscapeKeyDown,
  children,
}: {
  open: boolean
  onClose: () => void
  phone: boolean
  title: string
  description: string
  width: keyof typeof widths
  peek?: boolean
  onEscapeKeyDown?: (event: KeyboardEvent) => void
  children: ReactNode
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        showCloseButton={false}
        overlayClassName={cn('transition-opacity', peek && 'opacity-0')}
        className={cn(
          'flex flex-col gap-0 overflow-hidden p-0 transition-opacity',
          peek && 'pointer-events-none opacity-0',
          phone
            ? 'inset-0 h-dvh max-w-none translate-0 rounded-none border-0 pt-safe'
            : ['top-24 max-h-[min(720px,calc(100dvh-8rem))] translate-y-0', widths[width]],
        )}
        {...(onEscapeKeyDown && { onEscapeKeyDown })}
      >
        <DialogTitle className="sr-only">{title}</DialogTitle>
        <DialogDescription className="sr-only">{description}</DialogDescription>
        {children}
      </DialogContent>
    </Dialog>
  )
}
