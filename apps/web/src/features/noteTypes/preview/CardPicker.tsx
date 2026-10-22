import type { QueryMap } from '@keiko/commands'
import { Input } from '@keiko/ui-web/components/input'
import { Popover, PopoverContent, PopoverTrigger } from '@keiko/ui-web/components/popover'
import { cn } from '@keiko/ui-web/lib/utils'
import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { useT } from '@/lib/i18n/useT'
import { useQuery } from '@/lib/read/useQuery'
import { useSettled } from '@/lib/screen/useSettled'

const PICKER_CARDS = 20
const SEARCH_DELAY = 200

export type PreviewListCard = QueryMap['noteType.card.list']['result']['cards'][number]

/** The card shown, opening a searchable list of the type's cards. */
export function CardPicker({
  base,
  current,
  onPick,
}: {
  base: { noteTypeId: string; slot?: string }
  current: PreviewListCard | undefined
  onPick: (index: number) => void
}) {
  const t = useT()
  const [picking, setPicking] = useState(false)
  const [query, setQuery] = useState('')
  const [searched] = useSettled(query.trim(), SEARCH_DELAY)
  const list = useQuery(
    'noteType.card.list',
    picking ? { ...base, ...(searched ? { query: searched } : {}), limit: PICKER_CARDS } : null,
  )
  return (
    <Popover open={picking} onOpenChange={setPicking}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="flex h-10 min-w-0 flex-1 items-center gap-2.5 rounded-lg border border-line bg-surface px-3 text-start hover:bg-pane"
        >
          <span className="flex min-w-0 flex-1 flex-col leading-tight">
            <span dir="auto" className="truncate text-ui font-medium">
              {current?.label || '…'}
            </span>
            <span className="truncate text-caption text-ink-4">
              {current ? current.template : ''}
            </span>
          </span>
          <ChevronDown className="size-3.5 text-ink-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[360px] p-0">
        <div className="border-b border-line-soft p-2">
          <Input
            autoFocus
            value={query}
            placeholder={t('noteTypes.searchCards')}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <div className="max-h-[300px] overflow-y-auto py-1">
          {(list?.cards ?? []).map((card) => (
            <button
              key={card.cardId}
              type="button"
              className={cn(
                'flex w-full flex-col px-3 py-1.5 text-start hover:bg-pane',
                card.cardId === current?.cardId && 'bg-brand-soft',
              )}
              onClick={() => {
                onPick(card.index)
                setPicking(false)
              }}
            >
              <span dir="auto" className="truncate text-ui">
                {card.label || '…'}
              </span>
              <span className="text-caption text-ink-4">{card.template}</span>
            </button>
          ))}
          {list && list.cards.length === 0 && (
            <p className="px-3 py-3 text-ui text-ink-4">{t('noteTypes.noCardMatch')}</p>
          )}
          {list?.more && !searched && (
            <p className="px-3 py-2 text-meta text-ink-4">{t('noteTypes.searchForMore')}</p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
