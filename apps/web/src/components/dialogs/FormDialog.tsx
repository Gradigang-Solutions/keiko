import type { ReactNode } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import { cn } from '@keiko/ui-web/lib/utils'
import { DialogActions } from './DialogActions'

const widths = { sm: 'sm:max-w-sm', md: 'sm:max-w-md' }

const gaps = { '3': 'gap-3', '4': 'gap-4' }

/** Without a `description`, the title is read as one; `hideDescription` keeps it for screen readers. */
export function FormDialog({
  open = true,
  onClose,
  onOpen,
  title,
  description,
  hideDescription = false,
  width = 'md',
  submitLabel,
  submitDisabled = false,
  onSubmit,
  gap = '3',
  children,
}: {
  open?: boolean
  onClose: () => void
  onOpen?: () => void
  title: ReactNode
  description?: ReactNode
  hideDescription?: boolean
  width?: keyof typeof widths
  submitLabel: string
  submitDisabled?: boolean
  onSubmit: () => void
  gap?: keyof typeof gaps
  children: ReactNode
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className={widths[width]} onOpenAutoFocus={onOpen}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className={cn((hideDescription || !description) && 'sr-only')}>
            {description ?? title}
          </DialogDescription>
        </DialogHeader>
        <form
          className={cn('flex flex-col', gaps[gap])}
          onSubmit={(event) => {
            event.preventDefault()
            if (!submitDisabled) onSubmit()
          }}
        >
          {children}
          <DialogActions onCancel={onClose} action={submitLabel} disabled={submitDisabled} submit />
        </form>
      </DialogContent>
    </Dialog>
  )
}
