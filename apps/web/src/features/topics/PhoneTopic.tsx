import { queryTerm, TOPIC_SEPARATOR, topicName } from '@keiko/core'
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from '@keiko/ui-web/components/drawer'
import { Hash } from 'lucide-react'
import { useState } from 'react'
import { useRun } from '@/lib/errors'
import { useT } from '@/lib/language'
import { useQuery } from '@/lib/read'
import { PhoneTopicMaterials } from '@/features/material'
import { TopicMenu } from './TopicMenu'
import { TopicTree } from './TopicTree'
import { IconButton } from '@/components/buttons/IconButton'
import { Page } from '@/components/page/Page'
import { Panel } from '@/components/panel/Panel'
import { Section } from '@/components/panel/Section'
import { LinkRow } from '@/components/rows/LinkRow'
import { TopicRow } from '@/components/topics/TopicRow'
import { PhoneBar } from '@/components/PhoneBar'
import { StatsStrip, Summary, TopicHeader, type Topic } from './TopicPage'
import { metaLine } from '@/lib/i18n/metaLine'

export function PhoneTopic({ topic }: { topic: Topic }) {
  const t = useT()
  const run = useRun()
  const topics = useQuery('topic.list', { sort: 'name' })
  const [tree, setTree] = useState(false)
  const parentPath = topic.path.includes(TOPIC_SEPARATOR)
    ? topic.path.slice(0, topic.path.lastIndexOf(TOPIC_SEPARATOR))
    : null
  const parent = parentPath ? topics?.find((other) => other.path === parentPath) : undefined
  return (
    <Page layout="phone" top="bar">
      <PhoneBar
        back={{
          label: parent ? topicName(parent.path) : t('screen.topics'),
          onBack: () =>
            parent ? run('nav.topic.open', { topicId: parent.id }) : run('nav.topics.open'),
        }}
      />
      <TopicHeader
        topic={topic}
        phone
        actions={
          <>
            <IconButton
              label={t('topic.showTree')}
              shape="round"
              tone="normal"
              onClick={() => setTree(true)}
            >
              <Hash className="size-4.5" />
            </IconButton>
            <TopicMenu topic={topic} />
          </>
        }
      />
      <StatsStrip topic={topic} phone />
      {topic.subtopics.length > 0 && (
        <Section title={t('topic.subtopics')} heading="label">
          <Panel as="ul" clip="hidden">
            {topic.subtopics.map((sub) => (
              <TopicRow
                key={sub.id}
                name={topicName(sub.path)}
                detail={metaLine([
                  t('home.cards', { count: sub.cards }),
                  ...(sub.hasMaterial ? [t('topics.hasMaterial')] : []),
                ])}
                mastery={sub.mastery}
                onOpen={() => run('nav.topic.open', { topicId: sub.id })}
              />
            ))}
          </Panel>
        </Section>
      )}
      <Summary topic={topic} phone />
      <PhoneTopicMaterials topicId={topic.id} />
      <Panel clip="hidden">
        <LinkRow
          label={t('home.cards', { count: topic.cards })}
          value={t('topic.openInBrowse')}
          valueTone="link"
          command={['nav.browse.open', { query: queryTerm('tag', topic.path) }]}
        />
      </Panel>
      <Drawer open={tree} onOpenChange={setTree}>
        <DrawerContent>
          <DrawerHeader>
            <DrawerTitle>{t('screen.topics')}</DrawerTitle>
            <DrawerDescription className="sr-only">{t('topic.showTree')}</DrawerDescription>
          </DrawerHeader>
          <div className="min-h-0 overflow-y-auto px-4 pb-2">
            <TopicTree currentId={topic.id} onOpen={() => setTree(false)} />
          </div>
        </DrawerContent>
      </Drawer>
    </Page>
  )
}
