import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@keiko/ui-web/components/command'
import { Popover, PopoverContent, PopoverTrigger } from '@keiko/ui-web/components/popover'
import { themes, type ThemeId } from '@keiko/tokens'
import { cn } from '@keiko/ui-web/lib/utils'
import { Check, ChevronDown } from 'lucide-react'
import { useRef, useState } from 'react'
import { useT } from '@/lib/language'

function Swatch({ id, className }: { id: ThemeId; className?: string }) {
  const { colors } = themes[id]
  return (
    <span
      aria-hidden
      className={cn('flex shrink-0 items-center gap-1 rounded-md border px-1.5', className)}
      style={{ background: colors.paper, borderColor: colors.line }}
    >
      {[colors.accent, colors.ink3, colors.green, colors.red].map((color, i) => (
        <span key={i} className="size-2 rounded-full" style={{ background: color }} />
      ))}
    </span>
  )
}

export function ThemeSelect({
  id,
  value,
  groups,
  onChange,
  onPreview,
}: {
  id?: string
  value: ThemeId | undefined
  groups: readonly { label: string; ids: readonly ThemeId[] }[]
  onChange: (id: ThemeId) => void
  onPreview: (id: ThemeId | null) => void
}) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const [highlighted, setHighlighted] = useState('')
  // Scrolls to the chosen theme once: cmdk calls the list's ref on every render.
  const shown = useRef(false)
  const toggle = (next: boolean) => {
    setOpen(next)
    shown.current = false
    setHighlighted(next ? (value ?? '') : '')
    if (!next) onPreview(null)
  }
  const theme = value && themes[value]
  const showChosen = (list: HTMLDivElement | null) => {
    if (!list || shown.current) return
    shown.current = true
    list.querySelector('[data-selected="true"]')?.scrollIntoView({ block: 'center' })
  }
  return (
    <Popover open={open} onOpenChange={toggle}>
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          disabled={!theme}
          className="flex h-9 w-60 max-w-full items-center gap-2.5 rounded-lg border px-2.5 text-start text-ui disabled:opacity-50"
          style={
            theme
              ? {
                  background: theme.colors.paper,
                  borderColor: theme.colors.line,
                  color: theme.colors.ink1,
                }
              : undefined
          }
        >
          <span className="min-w-0 flex-1 truncate">{theme?.name}</span>
          {value && <Swatch id={value} className="h-5 border-0 px-0" />}
          <ChevronDown aria-hidden className="size-3.5 shrink-0 opacity-60" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 p-0">
        <Command
          value={highlighted}
          onValueChange={(next) => {
            setHighlighted(next)
            if (next in themes) onPreview(next as ThemeId)
          }}
        >
          <CommandInput placeholder={t('settings.theme.search')} />
          <CommandList className="max-h-[min(360px,50dvh)]" ref={showChosen}>
            <CommandEmpty>{t('settings.theme.none')}</CommandEmpty>
            {groups.map((group) => (
              <CommandGroup key={group.label} heading={groups.length > 1 ? group.label : undefined}>
                {group.ids.map((themeId) => (
                  <CommandItem
                    key={themeId}
                    value={themeId}
                    keywords={[themes[themeId].name]}
                    className="gap-2.5 text-ui"
                    onSelect={() => {
                      onChange(themeId)
                      toggle(false)
                    }}
                  >
                    <Swatch id={themeId} className="h-5" />
                    <span className="min-w-0 flex-1 truncate">{themes[themeId].name}</span>
                    {themeId === value && <Check aria-hidden className="size-3.5 text-ink-1" />}
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
