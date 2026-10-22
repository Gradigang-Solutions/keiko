import type { TopicFilter } from '@keiko/commands'
import { topicName } from '@keiko/core'
import { BackLink } from '@/shared/ui/page/BackLink'
import { Section } from '@/shared/ui/panel/Section'
import { useRun } from '@/shared/hooks/device/useRun'
import { metaLine } from '@/shared/lib/metaLine'
import { useT } from '@/shared/hooks/i18n/useT'
import { useQuery } from '@/shared/hooks/read/useQuery'
import { countAll, countMaterial, findInTree, withMaterial, type TreeNode } from '@/features/topics'
import { TopicRows } from './TopicRows'

export function TopicLevel({
  filter,
  trail,
  onTrail,
}: {
  filter: TopicFilter
  trail: TreeNode[]
  onTrail: (trail: TreeNode[]) => void
}) {
  const t = useT()
  const run = useRun()
  const tree = useQuery('topic.tree.get', {})
  const open = (topicId: string) => run('nav.topic.open', { topicId })
  const parent = trail.length > 0 && tree ? findInTree(tree, trail.at(-1)!.id) : undefined
  const level = (parent ? parent.children : (tree ?? [])).filter(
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
    onOpen: () => (node.children.length > 0 ? onTrail([...trail, node]) : open(node.id)),
  }))
  const list = <TopicRows rows={rows} empty={t('topics.noMatch')} />
  if (!parent) {
    return (
      <Section title={t('topics.library')} heading="label">
        {list}
      </Section>
    )
  }
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <BackLink
          label={trail.length > 1 ? topicName(trail.at(-2)!.path) : t('topics.library')}
          onBack={() => onTrail(trail.slice(0, -1))}
        />
        <button
          type="button"
          dir="auto"
          className="ms-auto font-mono text-ui text-brand-text"
          onClick={() => open(parent.id)}
        >
          {t('topics.openTopic', { topic: parent.name })}
        </button>
      </div>
      {list}
    </section>
  )
}
