import { queryTerm } from '@keiko/core'
import { Panel } from '@/shared/ui/panel/Panel'
import { LinkRow } from '@/shared/ui/rows/LinkRow'
import { useT } from '@/shared/hooks/i18n/useT'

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
