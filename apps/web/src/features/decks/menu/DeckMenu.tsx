import { type DeckColor, deckColors } from '@keiko/core'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@keiko/ui-web/components/dropdown-menu'
import { cn } from '@keiko/ui-web/lib/utils'
import { MoreHorizontal } from 'lucide-react'
import { useState } from 'react'
import { useDevice } from '@/lib/device/DeviceContext'
import { useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { IconButton } from '@/components/buttons/IconButton'
import { NameDialog } from '@/components/dialogs/NameDialog'
import { Swatch } from '../cells/Swatch'
import { DeleteDeckDialog } from './DeleteDeckDialog'
import { MoveDeckDialog } from './MoveDeckDialog'

/** A deck's menu: rename, colour, move and delete. */
export function DeckMenu({
  deck,
}: {
  deck: { id: string; name: string; color: DeckColor; parentId: string | null }
}) {
  const t = useT()
  const { bus } = useDevice()
  const run = useRun()
  const [open, setOpen] = useState<'rename' | 'move' | 'delete' | null>(null)
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconButton label={t('decks.more')}>
            <MoreHorizontal />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setOpen('rename')}>
            {t('decks.rename')}
          </DropdownMenuItem>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>{t('decks.color')}</DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="grid grid-cols-3 gap-1 p-1.5">
              {deckColors.map((color) => (
                <DropdownMenuItem
                  key={color}
                  aria-label={t(`color.${color}`)}
                  className={cn('justify-center p-1', color === deck.color && 'bg-pane')}
                  onSelect={() => run('deck.color.set', { deckId: deck.id, color })}
                >
                  <Swatch color={color} className="size-7" />
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuItem onSelect={() => setOpen('move')}>{t('decks.move')}</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem className="text-red" onSelect={() => setOpen('delete')}>
            {t('decks.delete')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <NameDialog
        title={t('decks.renameTitle')}
        initial={deck.name}
        submitLabel={t('decks.rename')}
        open={open === 'rename'}
        onClose={() => setOpen(null)}
        onSubmit={(name) => bus.execute('deck.rename', { deckId: deck.id, name })}
      />
      <MoveDeckDialog deck={deck} open={open === 'move'} onClose={() => setOpen(null)} />
      <DeleteDeckDialog deck={deck} open={open === 'delete'} onClose={() => setOpen(null)} />
    </>
  )
}
