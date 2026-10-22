import type { ReactNode } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'

const keep = (event: Event) => event.preventDefault()

/** A dialog the user must answer: no close button, Escape and clicks outside do nothing. */
export function RequiredDialog({
  title,
  description,
  choices,
  children,
}: {
  title: ReactNode
  description?: ReactNode
  choices?: ReactNode
  children?: ReactNode
}) {
  return (
    <Dialog open>
      <DialogContent
        showCloseButton={false}
        onEscapeKeyDown={keep}
        onPointerDownOutside={keep}
        {...(description ? {} : { 'aria-describedby': undefined })}
        className="max-w-md"
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        {choices && <div className="flex flex-col gap-2">{choices}</div>}
        {children}
      </DialogContent>
    </Dialog>
  )
}
