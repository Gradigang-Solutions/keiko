import type { TopicFilter } from '@keiko/commands'
import { Section } from '@/shared/ui/panel/Section'
import { useRun } from '@/shared/hooks/device/useRun'
import { metaLine } from '@/shared/lib/metaLine'
import { useT } from '@/shared/hooks/i18n/useT'
import { useQuery } from '@/shared/hooks/read/useQuery'
import { countAll, countMaterial, withMaterial } from '@/features/topics'
import { TopicRows } from './TopicRows'

export function LibraryTopics({ filter }: { filter: TopicFilter }) {
  const t = useT()
  const run = useRun()
  const tree = useQuery('topic.tree.get', {})
  const level = (tree ?? []).filter(
    (node) => filter === 'all' || (filter === 'with') === withMaterial(node),
  )
  const rows = level.map((node) => ({
    id: node.id,
    name: node.name,
    dot: node.path,
    detail:
      node.children.length > 0
        ? metaLine([
            t('topics.countTopics', { count: countAll(node) }),
            countMaterial(node) > 0
              ? t('topics.withMaterialCount', { count: countMaterial(node) })
              : t('topics.noneWithMaterial'),
          ])
        : metaLine([
            t('home.cards', { count: node.cards }),
            ...(node.hasMaterial ? [t('topics.hasMaterial')] : []),
          ]),
    mastery: node.mastery,
    onOpen: () => run('nav.topic.open', { topicId: node.id }),
  }))
  return (
    <Section title={t('topics.library')} heading="label">
      <TopicRows rows={rows} empty={t('topics.noMatch')} />
    </Section>
  )
}
