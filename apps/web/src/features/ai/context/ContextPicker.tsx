import { Popover, PopoverContent, PopoverTrigger } from '@keiko/ui-web/components/popover'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useT } from '@/lib/i18n/useT'
import { ContextSearch } from './ContextSearch'
import type { Pointer } from './useContextOptions'

/** The wide composer's popover to attach a deck, topic, material, card or session. */
export function ContextPicker({ onPick }: { onPick: (item: Pointer) => void }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className="flex h-7 items-center gap-1 rounded-md px-1.5 text-ui text-ink-3 hover:bg-pane hover:text-ink-1">
        <Plus className="size-3.5" />
        {t('ask.context')}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-1.5">
        {open && (
          <ContextSearch
            onPick={(item) => {
              onPick(item)
              setOpen(false)
            }}
          />
        )}
      </PopoverContent>
    </Popover>
  )
}
