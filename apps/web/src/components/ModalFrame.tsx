import { cn } from '@keiko/ui-web/lib/utils'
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
import { Kbd } from '@keiko/ui-web/components/kbd'
import type { ReactNode } from 'react'
import { usePhone } from '@/lib/phone'
import { useT } from '@/lib/language'

export function ModalFrame({
  open,
  title,
  description,
  width,
  phoneLayout,
  form,
  action,
  canSubmit,
  onCancel,
  children,
}: {
  open: boolean
  title: string
  description: string
  width: string
  phoneLayout: 'full' | 'sheet'
  form: string
  action: string
  canSubmit: boolean
  onCancel: () => void
  children: ReactNode
}) {
  const t = useT()
  const phone = usePhone()
  const onOpenChange = (next: boolean) => !next && onCancel()
  if (phone) {
    const sheet = phoneLayout === 'sheet'
    const Title = sheet ? DrawerTitle : DialogTitle
    const Description = sheet ? DrawerDescription : DialogDescription
    const body = (
      <>
        <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line-soft px-4">
          <button type="button" className="text-lead text-brand-text" onClick={onCancel}>
            {t('dialog.cancel')}
          </button>
          <Title className="flex-1 text-center text-lead font-semibold">{title}</Title>
          <button
            type="submit"
            form={form}
            disabled={!canSubmit}
            className="text-lead font-semibold text-brand-text disabled:text-ink-4"
          >
            {action}
          </button>
        </div>
        <Description className="sr-only">{description}</Description>
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4">{children}</div>
      </>
    )
    if (sheet) {
      return (
        <Drawer open={open} onOpenChange={onOpenChange}>
          <DrawerContent>{body}</DrawerContent>
        </Drawer>
      )
    }
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          showCloseButton={false}
          // A column: the dialog's grid would share the height with the header.
          className="inset-0 flex h-dvh w-full max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none p-0"
        >
          {body}
        </DialogContent>
      </Dialog>
    )
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          'top-14 max-h-[calc(100vh-7rem)] translate-y-0 gap-4.5 overflow-y-auto rounded-2xl',
          width,
        )}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {title}
            <Kbd className="ms-auto me-8">Esc</Kbd>
          </DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  )
}
