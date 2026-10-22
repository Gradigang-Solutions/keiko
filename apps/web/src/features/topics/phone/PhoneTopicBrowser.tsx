import { topicName } from '@keiko/core'
import { useState } from 'react'
import { MasteryBar } from '@/components/topics/MasteryBar'
import { FilterField } from '@/components/forms/FilterField'
import { PanelGrid } from '@/components/panel/PanelGrid'
import { Section } from '@/components/panel/Section'
import { useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { useQuery } from '@/lib/read/useQuery'
import { useView } from '@/lib/screen/views'
import { TopicFilterTabs } from '../list/TopicFilterTabs'
import { useRecentTopics } from '../recent/useRecentTopics'
import type { TreeNode } from '../tree/treeNodes'
import { TopicLevel } from './TopicLevel'
import { TopicRows } from './TopicRows'

/** Topics on phone: a search with its matches, or recent topics and the tree a level at a time. */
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
          <button
            key={topic.id}
            type="button"
            className="flex flex-col gap-2 rounded-xl border border-line bg-surface p-3 text-start"
            onClick={() => run('nav.topic.open', { topicId: topic.id })}
          >
            <span dir="auto" className="truncate font-mono text-micro text-ink-3">
              {topic.path}
            </span>
            <span dir="auto" className="font-serif text-reading leading-tight">
              {topic.title ?? topicName(topic.path)}
            </span>
            <MasteryBar mastery={topic.mastery} className="mt-auto" />
          </button>
        ))}
      </PanelGrid>
    </Section>
  )
}
