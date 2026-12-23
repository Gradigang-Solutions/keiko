import * as React from 'react'
import { cn } from '../lib/utils'
import { Popover as PopoverPrimitive } from 'radix-ui'
import { usePhone } from '../lib/phone'
import { Drawer, DrawerContent, DrawerTitle, DrawerTrigger } from './drawer'

const SheetContext = React.createContext(false)

/** On phone a bottom sheet, unless `sheet` is false (a popover anchored to a field being typed in). */
function Popover({
  sheet = true,
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Root> & { sheet?: boolean }) {
  const phone = usePhone()
  if (phone && sheet) {
    const { open, defaultOpen, onOpenChange, children } = props
    return (
      <SheetContext value>
        <Drawer
          {...(open === undefined ? {} : { open })}
          {...(defaultOpen === undefined ? {} : { defaultOpen })}
          {...(onOpenChange === undefined ? {} : { onOpenChange })}
        >
          {children}
        </Drawer>
      </SheetContext>
    )
  }
  return <PopoverPrimitive.Root data-slot="popover" {...props} />
}

function PopoverTrigger({ ...props }: React.ComponentProps<typeof PopoverPrimitive.Trigger>) {
  if (React.useContext(SheetContext)) return <DrawerTrigger {...props} />
  return <PopoverPrimitive.Trigger data-slot="popover-trigger" {...props} />
}

function PopoverContent({
  className,
  align = 'center',
  sideOffset = 4,
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Content>) {
  if (React.useContext(SheetContext))
    return (
      <DrawerContent
        data-holds="nothing"
        aria-describedby={undefined}
        onOpenAutoFocus={props.onOpenAutoFocus}
      >
        <DrawerTitle className="sr-only" />
        <div className="flex min-h-0 flex-col overflow-y-auto px-4 pb-2 text-body text-ink-2">
          {props.children}
        </div>
      </DrawerContent>
    )
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        data-slot="popover-content"
        data-holds="nothing"
        align={align}
        sideOffset={sideOffset}
        className={cn(
          'z-50 w-72 origin-(--radix-popover-content-transform-origin) rounded-md border bg-popover p-4 text-popover-foreground shadow-md outline-hidden data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95',
          className,
        )}
        {...props}
      />
    </PopoverPrimitive.Portal>
  )
}

function PopoverAnchor({ ...props }: React.ComponentProps<typeof PopoverPrimitive.Anchor>) {
  if (React.useContext(SheetContext)) return props.children
  return <PopoverPrimitive.Anchor data-slot="popover-anchor" {...props} />
}

function PopoverHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="popover-header"
      className={cn('flex flex-col gap-1 text-sm', className)}
      {...props}
    />
  )
}

function PopoverTitle({ className, ...props }: React.ComponentProps<'h2'>) {
  return <div data-slot="popover-title" className={cn('font-medium', className)} {...props} />
}

function PopoverDescription({ className, ...props }: React.ComponentProps<'p'>) {
  return (
    <p
      data-slot="popover-description"
      className={cn('text-muted-foreground', className)}
      {...props}
    />
  )
}

export {
  Popover,
  PopoverTrigger,
  PopoverContent,
  PopoverAnchor,
  PopoverHeader,
  PopoverTitle,
  PopoverDescription,
}
