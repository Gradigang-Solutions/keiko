import type { CSSProperties, ReactNode } from 'react'
import { Fragment, useRef, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@keiko/ui-web/components/command'
import { Popover, PopoverContent, PopoverTrigger } from '@keiko/ui-web/components/popover'

export type SearchSelectGroup = {
  id: string
  label?: string | undefined
  divided?: boolean
  items: readonly { value: string; keywords?: string[]; content: ReactNode }[]
}

export function SearchSelect({
  id,
  value,
  trigger,
  triggerStyle,
  disabled,
  groups,
  placeholder,
  empty,
  filter,
  onSelect,
  onHighlight,
}: {
  id?: string
  value: string | undefined
  trigger: ReactNode
  triggerStyle?: CSSProperties | undefined
  disabled?: boolean
  groups: readonly SearchSelectGroup[]
  placeholder: string
  empty: ReactNode
  filter?: (value: string, search: string) => number
  onSelect: (value: string) => void
  onHighlight?: (value: string | null) => void
}) {
  const [open, setOpen] = useState(false)
  const [highlighted, setHighlighted] = useState('')
  const chosen = useScrollToChosen()
  const toggle = (next: boolean) => {
    setOpen(next)
    chosen.reset()
    setHighlighted(next ? (value ?? '') : '')
    if (!next) onHighlight?.(null)
  }
  return (
    <Popover open={open} onOpenChange={toggle}>
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          disabled={disabled}
          className="flex h-9 w-60 max-w-full items-center gap-2.5 rounded-lg border border-line bg-surface px-2.5 text-start text-ui disabled:opacity-50"
          style={triggerStyle}
        >
          {trigger}
          <ChevronDown aria-hidden className="size-3.5 shrink-0 opacity-60" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 p-0">
        <Command
          value={highlighted}
          {...(filter && { filter })}
          onValueChange={(next) => {
            setHighlighted(next)
            onHighlight?.(next)
          }}
        >
          <CommandInput placeholder={placeholder} />
          <CommandList
            className="max-h-[min(360px,50dvh)]"
            ref={chosen.ref}
            onPointerMoveCapture={(event) => {
              if (event.pointerType === 'touch') event.stopPropagation()
            }}
          >
            <CommandEmpty>{empty}</CommandEmpty>
            {groups.map((group) => (
              <Fragment key={group.id}>
                {group.divided && <CommandSeparator />}
                <CommandGroup heading={group.label}>
                  {group.items.map((item) => (
                    <CommandItem
                      key={item.value}
                      value={item.value}
                      {...(item.keywords && { keywords: item.keywords })}
                      className="gap-2.5 text-ui"
                      onSelect={() => {
                        onSelect(item.value)
                        toggle(false)
                      }}
                    >
                      {item.content}
                      {item.value === value && (
                        <Check aria-hidden className="size-3.5 text-ink-1" />
                      )}
                    </CommandItem>
                  ))}
                </CommandGroup>
              </Fragment>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

/** Scrolls a cmdk list to its chosen item once per opening: cmdk calls the list's ref on every render. */
function useScrollToChosen() {
  const shown = useRef(false)
  const ref = (list: HTMLDivElement | null) => {
    if (!list || shown.current) return
    shown.current = true
    list.querySelector('[data-selected="true"]')?.scrollIntoView({ block: 'center' })
  }
  const reset = () => {
    shown.current = false
  }
  return { ref, reset }
}
