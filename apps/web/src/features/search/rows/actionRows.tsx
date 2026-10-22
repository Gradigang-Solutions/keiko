import { Shortcut } from '@keiko/ui-web/components/shortcut'
import { Plus, Sparkle } from 'lucide-react'
import { CommandKeys } from '@/components/controls/CommandKeys'
import type { Found, Row, RowContext } from './row'

/** With every kind shown: a new card in the first topic found, and asking the AI. */
export function actionRows(
  { results, filter }: Found,
  query: string,
  ask: (() => void) | null,
  { t, go }: RowContext,
): Row[] {
  if (filter !== 'all') return []
  const rows: Row[] = []
  const first = results.topics[0]
  if (first) {
    rows.push({
      key: 'new-card',
      group: 'actions',
      icon: <Plus />,
      title: t('search.newCardTagged', { topic: first.path }),
      end: <CommandKeys id="ui.newCard.open" />,
      open: () => go('ui.newCard.open', { topicIds: [first.id] }),
    })
  }
  if (ask) {
    rows.push({
      key: 'ask-ai',
      group: 'actions',
      icon: <Sparkle />,
      title: t('search.askAi', { query }),
      end: <Shortcut keys="Mod+Enter" />,
      open: ask,
    })
  }
  return rows
}
