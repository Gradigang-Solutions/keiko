import { queryTerm, TOPIC_SEPARATOR, topicName } from '@keiko/core'
import { Button } from '@keiko/ui-web/components/button'
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from '@keiko/ui-web/components/drawer'
import { ChevronRight, Hash, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { useRun } from '@/lib/errors'
import { useT } from '@/lib/language'
import { useQuery } from '@/lib/read'
import {
  AddLinkForm,
  DocumentCards,
  ImageFigure,
  LinkRows,
  MATERIAL_TYPES,
  Section,
  useAddMaterial,
  useMaterial,
} from './Material'
import { TopicMenu } from './TopicMenu'
import { TopicTree } from './TopicTree'
import { MasteryBar } from '@/components/Topic'
import { PhoneBar } from '@/components/PhoneBar'
import { StatsStrip, Summary, TopicHeader, type Topic } from './TopicPage'

export function PhoneTopic({ topic }: { topic: Topic }) {
  const t = useT()
  const run = useRun()
  const items = useMaterial(topic.id)
  const topics = useQuery('topic.list', { sort: 'name' })
  const [tree, setTree] = useState(false)
  const parentPath = topic.path.includes(TOPIC_SEPARATOR)
    ? topic.path.slice(0, topic.path.lastIndexOf(TOPIC_SEPARATOR))
    : null
  const parent = parentPath ? topics?.find((other) => other.path === parentPath) : undefined
  const add = useAddMaterial()
  const browse = useRef<HTMLInputElement>(null)
  return (
    <div className="flex flex-col gap-5 px-4 pt-1 pb-4">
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
            <button
              type="button"
              aria-label={t('topic.showTree')}
              className="flex size-8 items-center justify-center rounded-full text-ink-2 hover:bg-pane"
              onClick={() => setTree(true)}
            >
              <Hash className="size-4.5" />
            </button>
            <TopicMenu topic={topic} />
          </>
        }
      />
      <StatsStrip topic={topic} phone />
      {topic.subtopics.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="px-1 text-[12px] font-medium tracking-[0.04em] text-ink-4 uppercase">
            {t('topic.subtopics')}
          </h2>
          <ul className="overflow-hidden rounded-xl border border-line bg-surface">
            {topic.subtopics.map((sub) => (
              <li key={sub.id} className="border-b border-line-soft last:border-0">
                <button
                  type="button"
                  className="flex w-full items-center gap-3 px-4 py-3 text-start"
                  onClick={() => run('nav.topic.open', { topicId: sub.id })}
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span dir="auto" className="truncate font-mono text-[14px]">
                      {topicName(sub.path)}
                    </span>
                    <span className="text-[12.5px] text-ink-4">
                      {[
                        t('home.cards', { count: sub.cards }),
                        ...(sub.hasMaterial ? [t('topics.hasMaterial')] : []),
                      ].join(' · ')}
                    </span>
                  </span>
                  <MasteryBar mastery={sub.mastery} className="w-[96px]" />
                  <ChevronRight className="size-4 shrink-0 text-ink-4 rtl:-scale-x-100" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <Summary topic={topic} phone />
      <Section
        title={t('topic.material')}
        action={
          <Button variant="outline" size="sm" onClick={() => browse.current?.click()}>
            <Upload />
            {t('topic.upload')}
            <input
              ref={browse}
              type="file"
              multiple
              accept={MATERIAL_TYPES}
              className="hidden"
              onChange={(event) => {
                void add.addFiles(topic.id, [...(event.target.files ?? [])])
                event.target.value = ''
              }}
            />
          </Button>
        }
      >
        {items && items.filter((m) => m.kind !== 'link').length > 0 && (
          <div className="flex flex-col gap-2">
            <DocumentCards
              items={items.filter((m) => m.kind === 'document' || m.kind === 'note')}
            />
            <div className="flex flex-wrap gap-2">
              {items
                .filter((m) => m.kind === 'image')
                .map((item) => (
                  <ImageFigure key={item.id} item={item} />
                ))}
            </div>
          </div>
        )}
        {items && items.some((m) => m.kind === 'link') && (
          <LinkRows items={items.filter((m) => m.kind === 'link')} />
        )}
        <AddLinkForm onAdd={(url) => add.addLink(topic.id, url)} />
      </Section>
      <button
        type="button"
        className="flex items-center justify-between rounded-xl border border-line bg-surface px-4 py-3.5 text-[14px]"
        onClick={() => run('nav.browse.open', { query: queryTerm('tag', topic.path) })}
      >
        {t('home.cards', { count: topic.cards })}
        <span className="flex items-center gap-1 text-brand-text">
          {t('topic.openInBrowse')}
          <ChevronRight className="size-4 rtl:-scale-x-100" />
        </span>
      </button>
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
    </div>
  )
}
