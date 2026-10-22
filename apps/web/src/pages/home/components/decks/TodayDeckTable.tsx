import type { DeckSort } from '@keiko/commands'
import { Button } from '@keiko/ui-web/components/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@keiko/ui-web/components/dropdown-menu'
import { useRun } from '@/shared/hooks/device/useRun'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { saveView } from '@/shared/lib/screen/views'
import { useView } from '@/shared/hooks/screen/useView'
import { Panel } from '@/shared/ui/panel/Panel'
import { PanelHeader } from '@/shared/ui/panel/PanelHeader'
import { ColumnHead } from '@/shared/ui/table/ColumnHead'
import { TODAY_COLUMNS, TodayDeckRow } from './TodayDeckRow'
import { useTodayDecks } from '../../hooks/useTodayDecks'

export function TodayDeckTable() {
  const t = useT()
  const format = useFormat()
  const run = useRun()
  const sort = useView('home.deckSort')
  const decks = useTodayDecks(sort)
  if (!decks) return null
  return (
    <Panel clip="hidden" className="flex-[2_1_560px]">
      <PanelHeader title={t('home.decks')} count={format.number(decks.length)}>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="h-7 text-ui font-normal">
              {t('home.sortBy', { sort: t(`home.sort.${sort}`) })}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuRadioGroup
              value={sort}
              onValueChange={(value) => saveView('home.deckSort', value as DeckSort)}
            >
              {(['due', 'name', 'studied', 'maturity'] as const).map((value) => (
                <DropdownMenuRadioItem key={value} value={value}>
                  {t(`home.sort.${value}`)}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button
          variant="outline"
          size="sm"
          className="h-7 text-ui font-normal"
          onClick={() => run('ui.newDeck.open')}
        >
          {t('home.newDeck')}
        </Button>
      </PanelHeader>
      <div className="overflow-x-auto">
        <div className="min-w-[640px]">
          <ColumnHead columns={TODAY_COLUMNS}>
            <div>{t('home.column.name')}</div>
            <div className="text-end">{t('home.column.new')}</div>
            <div className="text-end">{t('home.column.learn')}</div>
            <div className="text-end">{t('home.column.due')}</div>
            <div>{t('home.column.maturity')}</div>
            <div>{t('home.column.lastStudied')}</div>
            <div />
          </ColumnHead>
          {decks.map((deck) => (
            <TodayDeckRow key={deck.id} deck={deck} />
          ))}
        </div>
      </div>
    </Panel>
  )
}
