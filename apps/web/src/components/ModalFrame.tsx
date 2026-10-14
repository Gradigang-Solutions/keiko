import { cn } from 'cn'
import {
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import { Kbd } from '@keiko/ui-web/components/kbd'
import type { ReactNode } from 'react'
import { usePhone } from '@/lib/phone'
import { useT } from '@/lib/language'

/**
 * A create modal's frame (10 §1, §5): on a desktop, a dialog 56 px from the top with its title,
 * description and Esc; on a phone, full screen (`full`) or a bottom sheet, with Cancel, the title
 * and the primary action (submitting the form named `form`) across the top.
 */
export function ModalFrame({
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
  title: string
  description: string
  /** Desktop width, as a Tailwind class (`sm:max-w-[720px]`). */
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
  if (phone) {
    return (
      <DialogContent
        showCloseButton={false}
        className={cn(
          // A column: the form takes the height under the header (the dialog's grid would share it).
          'flex max-w-none flex-col gap-0 rounded-none p-0',
          phoneLayout === 'full'
            ? 'inset-0 h-dvh w-full translate-x-0 translate-y-0'
            : 'inset-x-0 top-auto bottom-0 max-h-[90dvh] w-full translate-x-0 translate-y-0 rounded-t-2xl',
        )}
      >
        <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line-soft px-4">
          <button type="button" className="text-[15px] text-brand-text" onClick={onCancel}>
            {t('dialog.cancel')}
          </button>
          <DialogTitle className="flex-1 text-center text-[15px] font-semibold">
            {title}
          </DialogTitle>
          <button
            type="submit"
            form={form}
            disabled={!canSubmit}
            className="text-[15px] font-semibold text-brand-text disabled:text-ink-4"
          >
            {action}
          </button>
        </div>
        <DialogDescription className="sr-only">{description}</DialogDescription>
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4">{children}</div>
      </DialogContent>
    )
  }
  return (
    <DialogContent
      className={cn(
        'top-14 max-h-[calc(100vh-7rem)] translate-y-0 gap-[18px] overflow-y-auto rounded-2xl',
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
  )
}
