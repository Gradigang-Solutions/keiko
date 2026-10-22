import { topicName } from '@keiko/core'
import { firstPlainLine } from '@keiko/markdown'
import { FileText } from 'lucide-react'
import type { ReactNode } from 'react'
import { MasteryBar } from '@/features/topics'
import { TopicDot } from '@/shared/ui/TopicDot'
import { EmptyNote } from '@/shared/ui/feedback/EmptyNote'
import { Panel } from '@/shared/ui/panel/Panel'
import { MaterialIcon } from '@/features/material'
import { useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { metaLine } from '@/shared/lib/metaLine'
import type { ListedTopic } from '../../hooks/useTopicList'

export function TopicCard({ topic }: { topic: ListedTopic }) {
  const t = useT()
  const run = useRun()
  const meta = useMetaLine()
  return (
    <Panel pad="normal" className="relative hover:border-ink-4/40">
      <button
        type="button"
        aria-label={topic.title ?? topicName(topic.path)}
        className="absolute inset-0 rounded-xl"
        onClick={() => run('nav.topic.open', { topicId: topic.id })}
      />
      <span className="flex min-w-0 items-center gap-2">
        <TopicDot path={topic.path} />
        <span dir="auto" className="truncate font-mono text-meta text-ink-3">
          {topic.path}
        </span>
      </span>
      <span dir="auto" className="font-serif text-title leading-tight text-ink-1">
        {topic.title ?? topicName(topic.path)}
      </span>
      {topic.materials > 0 ? (
        <>
          {topic.summary && (
            <span dir="auto" className="line-clamp-2 text-ui text-ink-2">
              {firstPlainLine(topic.summary)}
            </span>
          )}
          <MaterialCounts kinds={topic.kinds} />
        </>
      ) : (
        <EmptyNote align="start" dashed icon={<FileText />}>
          {t('topics.noMaterialYet')}
        </EmptyNote>
      )}
      <MasteryBar mastery={topic.mastery} className="mt-auto pt-1" />
      <span className="text-meta text-ink-4">{meta(topic)}</span>
    </Panel>
  )
}

function MaterialCounts({ kinds }: { kinds: ListedTopic['kinds'] }) {
  const t = useT()
  const parts: [number, ReactNode, string][] = (['document', 'note', 'link', 'image'] as const).map(
    (kind) => [
      kinds[kind],
      <MaterialIcon key={kind} kind={kind} className="size-3" />,
      t(`topics.${kind}s`, { count: kinds[kind] }),
    ],
  )
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-meta text-ink-3">
      {parts
        .filter(([count]) => count > 0)
        .map(([, icon, label]) => (
          <span key={label} className="flex items-center gap-1.5">
            {icon}
            {label}
          </span>
        ))}
    </span>
  )
}

function useMetaLine() {
  const t = useT()
  return (topic: { cards: number; decks: number; due: number }) =>
    metaLine([
      t('home.cards', { count: topic.cards }),
      t('topics.decks', { count: topic.decks }),
      topic.due > 0 ? t('topics.due', { count: topic.due }) : t('topics.nothingDue'),
    ])
}
