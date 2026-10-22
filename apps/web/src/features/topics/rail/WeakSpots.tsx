import { Sparkle } from 'lucide-react'
import { TextLink } from '@/components/buttons/TextLink'
import { EmptyNote } from '@/components/feedback/EmptyNote'
import { Panel } from '@/components/panel/Panel'
import { PanelTitle } from '@/components/panel/PanelTitle'
import { useAskAi } from '@/lib/ai/useAskAi'
import { questionOf } from '@/lib/content/questionOf'
import { useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { useMinute } from '@/lib/read/useMinute'
import { useQueryOrNull } from '@/lib/read/useQuery'
import type { Topic } from '../useTopic'

/** The topic's three most-lapsed cards, with "ask why" when AI is on. */
export function WeakSpots({ topic }: { topic: Topic }) {
  const t = useT()
  const run = useRun()
  const askAi = useAskAi()
  const weak = useQueryOrNull('topic.weakSpots.get', { topicId: topic.id }, [useMinute()])
  if (!weak) return null
  return (
    <Panel as="section" pad="compact">
      <PanelTitle title={t('topic.weakSpots')} hint={t('topic.weakSpotsHint')} size="body" />
      {weak.length === 0 ? (
        <EmptyNote align="start">{t('topic.noWeakSpots')}</EmptyNote>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {weak.slice(0, 3).map((spot) => (
            <li key={spot.cardId}>
              <button
                type="button"
                className="flex w-full items-baseline gap-2 text-start text-ui hover:underline"
                onClick={() => run('ui.cardEditor.open', { cardId: spot.cardId })}
              >
                <span className="shrink-0 font-mono text-meta text-amber">
                  {t('topic.lapses', { count: spot.again })} {t('review.rating.again')}
                </span>
                <span dir="auto" className="min-w-0 truncate">
                  {questionOf({ id: spot.cardId, front: spot.front })}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {askAi && weak.length > 0 && (
        <TextLink className="self-start" onClick={() => askAi.analyzeWeakSpots(topic)}>
          <Sparkle />
          {t('topic.askWhy')}
        </TextLink>
      )}
    </Panel>
  )
}
