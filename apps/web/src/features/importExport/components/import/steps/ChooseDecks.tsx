import { importedDeckName, type DeckNode } from '@keiko/commands'
import { Checkbox } from '@keiko/ui-web/components/checkbox'
import { useState } from 'react'
import { DialogActions } from '@/shared/ui/dialogs/DialogActions'
import { Panel } from '@/shared/ui/panel/Panel'
import { ListRow } from '@/shared/ui/rows/ListRow'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useQuery } from '@/shared/hooks/read/useQuery'
import type { Inspection } from '../../../hooks/useImport'

export function ChooseDecks({
  inspection,
  onImport,
  onBack,
}: {
  inspection: Inspection
  onImport: (sourceDecks: number[]) => void
  onBack: () => void
}) {
  const t = useT()
  const format = useFormat()
  const decks = inspection.decks
    .filter((deck) => !deck.filtered)
    .toSorted((a, b) => a.path.join('::').localeCompare(b.path.join('::')))
  const [chosen, setChosen] = useState<ReadonlySet<number>>(
    () => new Set(decks.filter((deck) => deck.cards > 0).map((deck) => deck.sourceId)),
  )
  // Lower-cased paths: an imported deck named the same merges into it.
  const here = useQuery('deck.list', undefined)
  const paths = new Map<string, string>()
  const walk = (nodes: readonly DeckNode[]) => {
    for (const node of nodes) {
      paths.set(node.path.toLowerCase(), node.path)
      walk(node.children)
    }
  }
  walk(here ?? [])
  const cards = decks
    .filter((deck) => chosen.has(deck.sourceId))
    .reduce((sum, deck) => sum + deck.cards, 0)
  return (
    <div className="flex flex-col gap-3">
      <Panel as="ul" size="sm" clip="hidden">
        {decks.map((deck) => {
          const depth = deck.path.length - 1
          const merges = paths.get(deck.path.map(importedDeckName).join('::').toLowerCase())
          return (
            <ListRow as="li" key={deck.sourceId}>
              <label
                className="flex cursor-pointer items-center gap-2.5 py-2 pe-3"
                style={{ paddingInlineStart: 12 + depth * 18 }}
              >
                <Checkbox
                  checked={chosen.has(deck.sourceId)}
                  onCheckedChange={(on) =>
                    setChosen((current) => {
                      const next = new Set(current)
                      if (on === true) next.add(deck.sourceId)
                      else next.delete(deck.sourceId)
                      return next
                    })
                  }
                />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span dir="auto" className="truncate text-body">
                    {deck.path.at(-1)}
                  </span>
                  {merges && (
                    <span dir="auto" className="text-meta text-ink-4">
                      {t('import.merges', { deck: merges })}
                    </span>
                  )}
                </span>
                <span className="font-mono text-meta text-ink-4">{format.number(deck.cards)}</span>
              </label>
            </ListRow>
          )
        })}
      </Panel>
      <DialogActions
        onCancel={onBack}
        cancel={t('import.back')}
        action={t('import.importCards', { count: cards })}
        disabled={chosen.size === 0}
        onAction={() => onImport([...chosen])}
      />
    </div>
  )
}
