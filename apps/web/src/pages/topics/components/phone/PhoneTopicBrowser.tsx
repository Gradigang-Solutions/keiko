import { topicName } from '@keiko/core'
import { useState } from 'react'
import { MasteryBar } from '@/shared/ui/topics/MasteryBar'
import { FilterField } from '@/shared/ui/forms/FilterField'
import { PanelGrid } from '@/shared/ui/panel/PanelGrid'
import { Section } from '@/shared/ui/panel/Section'
import { useRun } from '@/shared/lib/device/errors'
import { useT } from '@/shared/hooks/i18n/useT'
import { useQuery } from '@/shared/hooks/read/useQuery'
import { useView } from '@/shared/lib/screen/views'
import { TopicFilterTabs } from '../list/TopicFilterTabs'
import { useRecentTopics } from '@/features/topics'
import type { TreeNode } from '@/features/topics'
import { TopicLevel } from './TopicLevel'
import { TopicRows } from './TopicRows'
import { Panel } from '@/shared/ui/panel/Panel'

export function PhoneTopicBrowser({ deckId }: { deckId?: string | undefined }) {
  const t = useT()
  const run = useRun()
  const filter = useView('topics.filter')
  const [text, setText] = useState('')
  const [trail, setTrail] = useState<TreeNode[]>([])
  const needle = text.trim()
  const matches = useQuery('topic.list', needle ? { filter, query: needle } : null) ?? []
  return (
    <>
      <FilterField
        value={text}
        onChange={setText}
        label={t('topics.filter')}
        placeholder={t('topics.filter')}
        frame="soft"
      />
      <TopicFilterTabs deckId={deckId} />
      {needle ? (
        <TopicRows
          rows={matches.map((topic) => ({
            id: topic.id,
            name: topic.path,
            detail: t('home.cards', { count: topic.cards }),
            mastery: topic.mastery,
            onOpen: () => run('nav.topic.open', { topicId: topic.id }),
          }))}
          empty={t('topics.noMatch')}
        />
      ) : (
        <>
          {trail.length === 0 && <ContinueTopics />}
          <TopicLevel filter={filter} trail={trail} onTrail={setTrail} />
        </>
      )}
    </>
  )
}

function ContinueTopics() {
  const t = useT()
  const run = useRun()
  const recent = useRecentTopics(2)
  if (!recent || recent.length === 0) return null
  return (
    <Section title={t('topics.continue')} heading="label">
      <PanelGrid cols={2} gap={3}>
        {recent.map((topic) => (
          <Panel
            as="button"
            key={topic.id}
            pad="compact"
            className="gap-2"
            onClick={() => run('nav.topic.open', { topicId: topic.id })}
          >
            <span dir="auto" className="truncate font-mono text-micro text-ink-3">
              {topic.path}
            </span>
            <span dir="auto" className="font-serif text-reading leading-tight">
              {topic.title ?? topicName(topic.path)}
            </span>
            <MasteryBar mastery={topic.mastery} className="mt-auto" />
          </Panel>
        ))}
      </PanelGrid>
    </Section>
  )
}
