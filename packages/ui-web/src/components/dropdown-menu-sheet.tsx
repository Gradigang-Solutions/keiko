import * as React from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeftIcon, CheckIcon, ChevronRightIcon } from 'lucide-react'
import { cn } from '../lib/utils'
import { Drawer, DrawerContent, DrawerTitle, DrawerTrigger } from './drawer'

type Level = { id: string; label: React.ReactNode }

type Sheet = {
  close: () => void
  levels: Level[]
  open: (level: Level) => void
  back: () => void
  slot: HTMLElement | null
  setSlot: (slot: HTMLElement | null) => void
}

const SheetContext = React.createContext<Sheet | null>(null)
const SubContext = React.createContext<string | null>(null)
const RadioContext = React.createContext<{
  value: string | undefined
  onValueChange: ((value: string) => void) | undefined
} | null>(null)

export const useMenuSheet = () => React.useContext(SheetContext)

const row =
  "flex min-h-12 w-full items-center gap-3 px-4 py-2 text-start text-lead outline-none select-none active:bg-pane disabled:opacity-50 [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-5 [&_svg:not([class*='text-'])]:text-ink-3"

export function MenuSheet({
  open: controlled,
  defaultOpen = false,
  onOpenChange,
  children,
}: {
  open?: boolean | undefined
  defaultOpen?: boolean | undefined
  onOpenChange?: ((open: boolean) => void) | undefined
  children?: React.ReactNode
}) {
  const [inner, setInner] = React.useState(defaultOpen)
  const [levels, setLevels] = React.useState<Level[]>([])
  const [slot, setSlot] = React.useState<HTMLElement | null>(null)
  const open = controlled ?? inner
  const isControlled = controlled !== undefined
  const setOpen = React.useCallback(
    (next: boolean) => {
      if (!isControlled) setInner(next)
      if (!next) setLevels((all) => (all.length === 0 ? all : []))
      onOpenChange?.(next)
    },
    [isControlled, onOpenChange],
  )
  const sheet = React.useMemo<Sheet>(
    () => ({
      close: () => setOpen(false),
      levels,
      open: (level) => setLevels((all) => [...all, level]),
      back: () => setLevels((all) => all.slice(0, -1)),
      slot,
      setSlot,
    }),
    [levels, setOpen, slot],
  )
  return (
    <SheetContext value={sheet}>
      <Drawer open={open} onOpenChange={setOpen}>
        {children}
      </Drawer>
    </SheetContext>
  )
}

export const MenuSheetTrigger = DrawerTrigger

export function MenuSheetContent({
  title,
  onCloseAutoFocus,
  children,
}: {
  title?: string | undefined
  onCloseAutoFocus?: ((event: Event) => void) | undefined
  children?: React.ReactNode
}) {
  const sheet = useMenuSheet()!
  const current = sheet.levels.at(-1)
  return (
    <DrawerContent
      data-holds="nothing"
      aria-describedby={undefined}
      onCloseAutoFocus={onCloseAutoFocus}
    >
      <DrawerTitle
        dir="auto"
        className={cn(
          'truncate border-b border-line-soft px-4 pt-3 pb-3.5 text-center text-ui font-medium text-ink-3',
          !title && 'sr-only',
        )}
      >
        {title ?? ''}
      </DrawerTitle>
      <div className="flex min-h-0 flex-col overflow-y-auto py-1">
        {current && (
          <button
            type="button"
            className={cn(row, 'border-b border-line-soft font-semibold')}
            onClick={sheet.back}
          >
            <ArrowLeftIcon className="rtl:-scale-x-100" />
            {current.label}
          </button>
        )}
        <div hidden={current !== undefined}>{children}</div>
        <div ref={sheet.setSlot} />
      </div>
    </DrawerContent>
  )
}

export function MenuSheetSub({ children }: { children?: React.ReactNode }) {
  return <SubContext value={React.useId()}>{children}</SubContext>
}

export function MenuSheetSubTrigger({
  className,
  children,
}: {
  className?: string | undefined
  children?: React.ReactNode
}) {
  const sheet = useMenuSheet()!
  const id = React.useContext(SubContext)!
  return (
    <button
      type="button"
      className={cn(row, className)}
      onClick={() => sheet.open({ id, label: children })}
    >
      {children}
      <ChevronRightIcon className="ms-auto rtl:-scale-x-100" />
    </button>
  )
}

export function MenuSheetSubContent({ children }: { children?: React.ReactNode }) {
  const sheet = useMenuSheet()!
  const id = React.useContext(SubContext)
  const shown = sheet.levels.some((level) => level.id === id)
  if (!shown || !sheet.slot) return null
  return createPortal(<div hidden={sheet.levels.at(-1)?.id !== id}>{children}</div>, sheet.slot)
}

type ItemProps = {
  className?: string | undefined
  disabled?: boolean | undefined
  variant?: 'default' | 'destructive' | undefined
  onSelect?: ((event: Event) => void) | undefined
  onClick?: React.MouseEventHandler<HTMLElement> | undefined
  children?: React.ReactNode
}

function useSelect(onSelect: ItemProps['onSelect'], then?: () => void) {
  const sheet = useMenuSheet()!
  return () => {
    const event = new Event('menu.select', { cancelable: true })
    onSelect?.(event)
    then?.()
    if (!event.defaultPrevented) sheet.close()
  }
}

export function MenuSheetItem({
  className,
  disabled,
  variant,
  onSelect,
  onClick,
  children,
}: ItemProps) {
  const select = useSelect(onSelect)
  return (
    <button
      type="button"
      disabled={disabled}
      className={cn(row, variant === 'destructive' && 'text-red', className)}
      onClick={(event) => {
        onClick?.(event)
        select()
      }}
    >
      {children}
    </button>
  )
}

export function MenuSheetCheckboxItem({
  checked,
  onCheckedChange,
  ...props
}: ItemProps & {
  checked?: boolean | 'indeterminate' | undefined
  onCheckedChange?: ((checked: boolean) => void) | undefined
}) {
  const select = useSelect(props.onSelect, () => onCheckedChange?.(checked !== true))
  return <Choice {...props} chosen={checked === true} onChoose={select} />
}

export function MenuSheetRadioGroup({
  value,
  onValueChange,
  children,
}: {
  value?: string | undefined
  onValueChange?: ((value: string) => void) | undefined
  children?: React.ReactNode
}) {
  const group = React.useMemo(() => ({ value, onValueChange }), [value, onValueChange])
  return <RadioContext value={group}>{children}</RadioContext>
}

export function MenuSheetRadioItem({ value, ...props }: ItemProps & { value: string }) {
  const group = React.useContext(RadioContext)
  const select = useSelect(props.onSelect, () => group?.onValueChange?.(value))
  return <Choice {...props} chosen={group?.value === value} onChoose={select} />
}

function Choice({
  className,
  disabled,
  chosen,
  onChoose,
  children,
}: ItemProps & { chosen: boolean; onChoose: () => void }) {
  return (
    <button
      type="button"
      role="menuitemcheckbox"
      aria-checked={chosen}
      disabled={disabled}
      className={cn(row, className)}
      onClick={onChoose}
    >
      <span className="flex min-w-0 flex-1 items-center gap-3">{children}</span>
      <CheckIcon className={cn('text-brand-text', !chosen && 'invisible')} />
    </button>
  )
}

export function MenuSheetLabel({ className, ...props }: React.ComponentProps<'div'>) {
  return <div className={cn('px-4 pt-3 pb-1 text-ui text-ink-4', className)} {...props} />
}

export function MenuSheetSeparator() {
  return <hr className="my-1 border-line-soft" />
}
