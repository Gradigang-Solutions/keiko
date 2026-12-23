import { Drawer, DrawerContent, DrawerTitle } from '@keiko/ui-web/components/drawer'
import { cn } from '@keiko/ui-web/lib/utils'
import { X } from 'lucide-react'
import type { ReactNode } from 'react'

export function OverlayPanel({
  label,
  closeLabel,
  phone,
  onClose,
  className,
  drawerClassName,
  children,
}: {
  label: string
  closeLabel: string
  phone: boolean
  onClose: () => void
  className?: string
  drawerClassName?: string
  children: ReactNode
}) {
  const close = (
    <button
      type="button"
      aria-label={closeLabel}
      onClick={onClose}
      className="absolute end-3 top-3 z-10 flex size-8 items-center justify-center rounded-full text-ink-3 hover:bg-pane"
    >
      <X className="size-4" />
    </button>
  )
  if (phone)
    return (
      <Drawer open onOpenChange={(open) => !open && onClose()}>
        <DrawerContent
          data-holds="nothing"
          aria-describedby={undefined}
          className={cn(drawerClassName)}
        >
          <DrawerTitle className="sr-only">{label}</DrawerTitle>
          {close}
          {children}
        </DrawerContent>
      </Drawer>
    )
  return (
    <section
      aria-label={label}
      className={cn(
        'absolute end-0 top-[env(safe-area-inset-top)] bottom-[env(safe-area-inset-bottom)] z-20 flex w-overlay max-w-full flex-col border-s border-line bg-surface shadow-overlay',
        className,
      )}
    >
      {close}
      {children}
    </section>
  )
}
