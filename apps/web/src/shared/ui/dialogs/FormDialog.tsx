import { type ReactNode, useId } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
} from '@keiko/ui-web/components/drawer'
import { cn } from '@keiko/ui-web/lib/utils'
import { usePhone } from '@/shared/hooks/usePhone'
import { DialogActions } from './DialogActions'
import { SheetBar } from './modal/SheetBar'

const gaps = { '3': 'gap-3', '4': 'gap-4' }

/** Without a `description`, the title is read as one; `hideDescription` keeps it for screen readers. */
export function FormDialog({
  open = true,
  onClose,
  onOpen,
  title,
  description,
  hideDescription = false,
  submitLabel,
  submitDisabled = false,
  onSubmit,
  gap = '3',
  phoneLayout = 'dialog',
  children,
}: {
  open?: boolean
  onClose: () => void
  onOpen?: () => void
  title: ReactNode
  description?: ReactNode
  hideDescription?: boolean
  submitLabel: string
  submitDisabled?: boolean
  onSubmit: () => void
  gap?: keyof typeof gaps
  phoneLayout?: 'dialog' | 'sheet'
  children: ReactNode
}) {
  const formId = useId()
  const phone = usePhone()
  const onOpenChange = (next: boolean) => !next && onClose()
  const submit = (event: { preventDefault: () => void }) => {
    event.preventDefault()
    if (!submitDisabled) onSubmit()
  }
  if (phone && phoneLayout === 'sheet')
    return (
      <Drawer open={open} onOpenChange={onOpenChange}>
        <DrawerContent onOpenAutoFocus={onOpen}>
          <SheetBar
            title={title}
            titleAs={DrawerTitle}
            onCancel={onClose}
            action={submitLabel}
            form={formId}
            canSubmit={!submitDisabled}
          />
          <DrawerDescription className="sr-only">{description ?? title}</DrawerDescription>
          <form
            id={formId}
            className={cn('flex min-h-0 flex-1 flex-col overflow-y-auto p-4', gaps[gap])}
            onSubmit={submit}
          >
            {children}
          </form>
        </DrawerContent>
      </Drawer>
    )
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-prompt" onOpenAutoFocus={onOpen}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className={cn((hideDescription || !description) && 'sr-only')}>
            {description ?? title}
          </DialogDescription>
        </DialogHeader>
        <form className={cn('flex flex-col', gaps[gap])} onSubmit={submit}>
          {children}
          <DialogActions onCancel={onClose} action={submitLabel} disabled={submitDisabled} submit />
        </form>
      </DialogContent>
    </Dialog>
  )
}
