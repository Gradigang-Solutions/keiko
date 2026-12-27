import * as React from 'react'
import { CheckIcon } from 'lucide-react'
import { cn } from '../lib/utils'
import { Drawer, DrawerContent, DrawerTitle } from './drawer'

type Labels = {
  get: (value: string) => React.ReactNode
  set: (value: string, label: React.ReactNode) => () => void
  subscribe: (listener: () => void) => () => void
}

function createLabels(): Labels {
  const labels = new Map<string, React.ReactNode>()
  const listeners = new Set<() => void>()
  const notify = () => listeners.forEach((listener) => listener())
  return {
    get: (value) => labels.get(value),
    set: (value, label) => {
      labels.set(value, label)
      notify()
      return () => {
        if (labels.get(value) !== label) return
        labels.delete(value)
        notify()
      }
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

type Sheet = {
  value: string | undefined
  choose: (value: string) => void
  open: boolean
  setOpen: (open: boolean) => void
  labels: Labels
}

const SheetContext = React.createContext<Sheet | null>(null)
const RegisterContext = React.createContext(false)

export const useSelectSheet = () => React.useContext(SheetContext)

export function SelectSheet({
  value: controlled,
  defaultValue,
  onValueChange,
  open: openControlled,
  defaultOpen = false,
  onOpenChange,
  children,
}: {
  value?: string | undefined
  defaultValue?: string | undefined
  onValueChange?: ((value: string) => void) | undefined
  open?: boolean | undefined
  defaultOpen?: boolean | undefined
  onOpenChange?: ((open: boolean) => void) | undefined
  children?: React.ReactNode
}) {
  const [inner, setInner] = React.useState(defaultValue)
  const [openInner, setOpenInner] = React.useState(defaultOpen)
  const [labels] = React.useState(createLabels)
  const open = openControlled ?? openInner
  const value = controlled ?? inner
  const sheet = React.useMemo<Sheet>(() => {
    const setOpen = (next: boolean) => {
      if (openControlled === undefined) setOpenInner(next)
      onOpenChange?.(next)
    }
    const choose = (next: string) => {
      if (controlled === undefined) setInner(next)
      onValueChange?.(next)
      setOpen(false)
    }
    return { value, choose, open, setOpen, labels }
  }, [value, open, controlled, openControlled, onValueChange, onOpenChange, labels])
  return <SheetContext value={sheet}>{children}</SheetContext>
}

export function useChosenLabel() {
  const sheet = useSelectSheet()!
  return React.useSyncExternalStore(sheet.labels.subscribe, () =>
    sheet.value ? sheet.labels.get(sheet.value) : undefined,
  )
}

export function SelectSheetContent({ children }: { children?: React.ReactNode }) {
  const sheet = useSelectSheet()!
  return (
    <>
      <div hidden>
        <RegisterContext value>{children}</RegisterContext>
      </div>
      <Drawer open={sheet.open} onOpenChange={sheet.setOpen}>
        <DrawerContent data-holds="nothing" aria-describedby={undefined}>
          <DrawerTitle className="sr-only" />
          <div role="listbox" className="flex min-h-0 flex-col overflow-y-auto pb-1">
            {children}
          </div>
        </DrawerContent>
      </Drawer>
    </>
  )
}

export function SelectSheetItem({
  value,
  disabled,
  className,
  children,
}: {
  value: string
  disabled?: boolean | undefined
  className?: string | undefined
  children?: React.ReactNode
}) {
  const sheet = useSelectSheet()!
  const registering = React.useContext(RegisterContext)
  React.useLayoutEffect(
    () => (registering ? sheet.labels.set(value, children) : undefined),
    [registering, sheet.labels, value, children],
  )
  if (registering) return null
  const chosen = sheet.value === value
  return (
    <button
      type="button"
      role="option"
      aria-selected={chosen}
      disabled={disabled}
      className={cn(
        "flex min-h-12 w-full items-center gap-3 px-4 py-2 text-start text-lead outline-none select-none active:bg-pane disabled:opacity-50 [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-5",
        className,
      )}
      onClick={() => sheet.choose(value)}
    >
      <span className="flex min-w-0 flex-1 items-center gap-2">{children}</span>
      <CheckIcon className={cn('text-brand-text', !chosen && 'invisible')} />
    </button>
  )
}

export function SelectSheetLabel({ className, ...props }: React.ComponentProps<'div'>) {
  if (React.useContext(RegisterContext)) return null
  return <div className={cn('px-4 pt-3 pb-1 text-ui text-ink-4', className)} {...props} />
}

export function SelectSheetSeparator() {
  if (React.useContext(RegisterContext)) return null
  return <hr className="my-1 border-line-soft" />
}

export function SelectSheetTrigger({
  className,
  children,
  ...props
}: Omit<React.ComponentProps<'button'>, 'type' | 'onClick'>) {
  const sheet = useSelectSheet()!
  const label = useChosenLabel()
  return (
    <button
      type="button"
      data-placeholder={label === undefined ? '' : undefined}
      className={className}
      {...props}
      onClick={() => sheet.setOpen(true)}
    >
      {children}
    </button>
  )
}

export function SelectSheetValue({ placeholder }: { placeholder?: React.ReactNode }) {
  const label = useChosenLabel()
  return <span data-slot="select-value">{label ?? placeholder}</span>
}
