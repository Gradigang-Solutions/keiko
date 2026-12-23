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
import { useState, type ReactNode } from 'react'
import { usePhone } from '@/shared/hooks/usePhone'
import { SheetBar } from './SheetBar'
import { ModalReady } from '@/shared/hooks/useModalReady'

const widths = { form: 'sm:max-w-form', editor: 'sm:max-w-editor' }

export function ModalFrame({
  open,
  title,
  description,
  size,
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
  size: keyof typeof widths
  phoneLayout: 'full' | 'sheet'
  form: string
  action: string
  canSubmit?: boolean
  onCancel: () => void
  children: ReactNode
}) {
  const phone = usePhone()
  const [ready, setReady] = useState(false)
  const onOpenChange = (next: boolean) => !next && onCancel()
  const content = <ModalReady.Provider value={setReady}>{children}</ModalReady.Provider>
  if (phone) {
    const sheet = phoneLayout === 'sheet'
    const Title = sheet ? DrawerTitle : DialogTitle
    const Description = sheet ? DrawerDescription : DialogDescription
    const body = (
      <>
        <SheetBar
          title={title}
          titleAs={Title}
          onCancel={onCancel}
          action={action}
          form={form}
          canSubmit={canSubmit ?? ready}
        />
        <Description className="sr-only">{description}</Description>
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4">{content}</div>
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
          className="inset-0 flex h-dvh w-full max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none p-0 pt-safe pb-safe"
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
          widths[size],
        )}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {title}
            <Kbd className="ms-auto me-8">Esc</Kbd>
          </DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {content}
      </DialogContent>
    </Dialog>
  )
}
