import { useState } from 'react'
import { TextLink } from '@/components/buttons/TextLink'
import { ListRow } from '@/components/rows/ListRow'
import { TableHead } from '@/components/table/TableHead'
import { questionOf } from '@/lib/content/questionOf'
import { useFormat } from '@/lib/i18n/useFormat'
import { metaLine } from '@/lib/i18n/metaLine'
import { useT } from '@/lib/i18n/useT'
import type { Facts, ItemImpact } from '../types'

const FIRST = 5

/** The cards a change touches: their state, due date or deck now and after. */
export function AffectedCards({
  item,
  onBrowse,
}: {
  item: ItemImpact
  onBrowse: (query: string) => void
}) {
  const t = useT()
  const describe = useFacts()
  const [all, setAll] = useState(false)
  const { lines, total } = item.cards
  // A card's due date goes with its state.
  const changed = [...new Set(lines.flatMap((line) => Object.keys(line.after)))] as (keyof Facts)[]
  const before = changed.includes('state')
    ? [...new Set<keyof Facts>([...changed, 'due'])]
    : changed
  const moving = changed.includes('deck')
  return (
    <div className="border-t border-line-soft">
      <table className="w-full text-ui">
        <TableHead>
          <tr className="text-start">
            <th className="px-4 py-1.5 text-start font-medium">{t('ask.impact.card')}</th>
            {!moving && (
              <th className="px-4 py-1.5 text-start font-medium max-sm:hidden">
                {t('ask.impact.deck')}
              </th>
            )}
            <th className="px-4 py-1.5 text-start font-medium">{t('ask.impact.nowAfter')}</th>
          </tr>
        </TableHead>
        <tbody>
          {(all ? lines : lines.slice(0, FIRST)).map((line) => (
            <ListRow as="tr" key={line.cardId} className="align-top">
              <td dir="auto" className="max-w-[300px] px-4 py-2 font-serif text-lead text-ink-1">
                {questionOf({ id: line.cardId, front: line.front }) || '-'}
              </td>
              {!moving && (
                <td dir="auto" className="px-4 py-2 text-ink-3 max-sm:hidden">
                  {line.now?.deck ?? ''}
                </td>
              )}
              <td className="px-4 py-2 text-ink-3">
                {line.now ? (
                  <>
                    <span>{describe(line.now, before)}</span>
                    <span className="mx-1.5 text-muted rtl:-scale-x-100">→</span>
                    <span className="font-medium text-ink-1">{describe(line.after, changed)}</span>
                  </>
                ) : (
                  <span>{t('ask.impact.gone')}</span>
                )}
              </td>
            </ListRow>
          ))}
        </tbody>
      </table>
      <div className="flex flex-wrap gap-4 border-t border-line-soft px-4 py-2 text-ui">
        {!all && total > FIRST && (
          <TextLink onClick={() => setAll(true)}>
            {t('ask.impact.showAll', { count: total })}
          </TextLink>
        )}
        {item.browse && (
          <TextLink icon="out" onClick={() => item.browse && onBrowse(item.browse)}>
            {t('ask.impact.browse')}
          </TextLink>
        )}
        {lines.length < total && (
          <span className="text-ink-4">
            {t('ask.impact.listed', { count: lines.length, total })}
          </span>
        )}
      </div>
    </div>
  )
}

function useFacts() {
  const t = useT()
  const format = useFormat()
  return (facts: Partial<Facts>, changed: readonly (keyof Facts)[]): string => {
    const words: string[] = []
    for (const key of changed) {
      if (key === 'state' && facts.state) {
        const state = facts.state === 'relearning' ? 'learning' : facts.state
        words.push(t(`browse.status.${state}`))
      }
      // In study days, as Browse's Due column has it.
      if (key === 'due' && facts.dueInDays != null)
        words.push(t('ask.impact.due', { when: format.inDays(facts.dueInDays) }))
      if (key === 'deck' && facts.deck) words.push(facts.deck)
      if (key === 'suspended' && facts.suspended !== undefined)
        words.push(t(facts.suspended ? 'browse.status.suspended' : 'ask.impact.active'))
      if (key === 'buried' && facts.buried !== undefined)
        words.push(t(facts.buried ? 'browse.status.buried' : 'ask.impact.active'))
      if (key === 'flag' && facts.flag !== undefined)
        words.push(t(facts.flag ? 'browse.status.flagged' : 'ask.impact.noFlag'))
      if (key === 'position' && facts.position != null)
        words.push(t('ask.impact.position', { position: facts.position }))
    }
    return metaLine(words)
  }
}
