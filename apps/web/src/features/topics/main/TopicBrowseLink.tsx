import { queryTerm } from '@keiko/core'
import { Panel } from '@/components/panel/Panel'
import { LinkRow } from '@/components/rows/LinkRow'
import { useT } from '@/lib/i18n/useT'

/** On phone: the topic's card count, opening them in Browse. */
export function TopicBrowseLink({ topic }: { topic: { path: string; cards: number } }) {
  const t = useT()
  return (
    <Panel clip="hidden">
      <LinkRow
        label={t('home.cards', { count: topic.cards })}
        value={t('topic.openInBrowse')}
        valueTone="link"
        command={['nav.browse.open', { query: queryTerm('tag', topic.path) }]}
      />
    </Panel>
  )
}
