import { type DeckColor, deckColors } from '@keiko/core'
import { Popover, PopoverContent, PopoverTrigger } from '@keiko/ui-web/components/popover'
import { Check, ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { useT } from '@/lib/i18n/useT'
import { Swatch } from '../cells/Swatch'

/** The new deck's colour: a swatch that opens the colours to choose from. */
export function DeckColorPicker({
  value,
  onChange,
  label,
}: {
  value: DeckColor
  onChange: (color: DeckColor) => void
  label: string
}) {
  const t = useT()
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={label}
          className="flex h-9 items-center gap-1 rounded-md border border-line bg-surface ps-1.5 pe-1 hover:bg-pane"
        >
          <Swatch color={value} className="size-6" />
          <ChevronDown className="size-3.5 text-ink-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="grid w-auto grid-cols-3 gap-1.5 p-2">
        {deckColors.map((color) => (
          <button
            key={color}
            type="button"
            aria-label={t(`color.${color}`)}
            aria-pressed={color === value}
            className="relative rounded-md p-0.5 hover:bg-pane"
            onClick={() => {
              onChange(color)
              setOpen(false)
            }}
          >
            <Swatch color={color} className="size-8" />
            {color === value && (
              <Check className="absolute -end-0.5 -top-0.5 size-3.5 rounded-full bg-surface text-ink-1" />
            )}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  )
}
