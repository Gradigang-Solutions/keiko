import { cardStatuses, queryTerm } from '@keiko/core'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@keiko/ui-web/components/dropdown-menu'
import { Plus } from 'lucide-react'
import { useT } from '@/shared/hooks/i18n/useT'
import { useQuery } from '@/shared/hooks/read/useQuery'
import { useDeckOptions } from '@/shared/hooks/useDeckOptions'

export function AddFilter({ onAdd }: { onAdd: (term: string) => void }) {
  const t = useT()
  const decks = useDeckOptions()
  const topics = useQuery('topic.list', { sort: 'name' })
  const noteTypes = useQuery('noteType.list', undefined)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="inline-flex h-7 items-center gap-1 rounded-md border border-dashed border-line px-2 text-ui text-ink-3 hover:bg-pane"
        >
          <Plus className="size-3.5" />
          {t('browse.addFilter')}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>{t('browse.field.deck')}</DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="max-h-80 overflow-y-auto">
            {(decks ?? []).map((deck) => (
              <DropdownMenuItem key={deck.id} onSelect={() => onAdd(queryTerm('deck', deck.path))}>
                <span dir="auto">{deck.path}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>{t('browse.field.tag')}</DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="max-h-80 overflow-y-auto">
            {(topics ?? []).map((topic) => (
              <DropdownMenuItem key={topic.id} onSelect={() => onAdd(queryTerm('tag', topic.path))}>
                <span dir="auto" className="font-mono text-ui">
                  {topic.path}
                </span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>{t('browse.field.note')}</DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="max-h-80 overflow-y-auto">
            {(noteTypes ?? []).map((type) => (
              <DropdownMenuItem key={type.id} onSelect={() => onAdd(queryTerm('note', type.name))}>
                <span dir="auto">{type.name}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>{t('browse.field.is')}</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            {cardStatuses.map((status) => (
              <DropdownMenuItem key={status} onSelect={() => onAdd(queryTerm('is', status))}>
                {t(`browse.status.${status}`)}
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
