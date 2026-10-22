import { queryTerm } from '@keiko/core'
import { Button } from '@keiko/ui-web/components/button'
import { Play } from 'lucide-react'
import { useRun } from '@/lib/device/errors'
import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { useMinute } from '@/lib/read/useMinute'
import { useQueryOrNull } from '@/lib/read/useQuery'
import { useStartReview } from '@/features/review'
import { PhoneBar } from '@/components/phoneBar/PhoneBar'
import { EmptyNote } from '@/components/feedback/EmptyNote'
import { Metric } from '@/components/figures/Metric'
import { MetricStrip } from '@/components/figures/MetricStrip'
import { Page } from '@/components/page/Page'
import { Panel } from '@/components/panel/Panel'
import { Section } from '@/components/panel/Section'
import { DeckStudySettings } from '../settings/DeckStudySettings'
import { PresetPicker } from '../settings/PresetPicker'
import type { Own } from '../settings/settingsDraft'
import { useDeckToday } from '../useDeckToday'
import { DeckHeader } from './DeckHeader'
import { DeckNoteTypes } from './DeckNoteTypes'
import { DeckTopics } from './DeckTopics'

/** A deck: today's figures, Study and Browse, its topics and note types, its preset and settings. A panel, or on phone a screen. */
export function DeckDetail({ deckId, phone }: { deckId: string; phone: boolean }) {
  const t = useT()
  const format = useFormat()
  const run = useRun()
  const startReview = useStartReview()
  const deck = useQueryOrNull('deck.get', { deckId })
  const today = useDeckToday(deckId, useMinute())
  if (deck === null) {
    return (
      <EmptyNote dashed space="roomy">
        {t('screen.notFound')}
      </EmptyNote>
    )
  }
  if (!deck) return null
  const figures = [
    [today?.review, t('decks.due'), 'normal'],
    [today?.learning, t('decks.learning'), 'warn'],
    [today?.new, t('decks.new'), 'brand'],
    [deck.total, t('decks.total'), 'normal'],
  ] as const

  const body = (
    <>
      {phone && (
        <PhoneBar back={{ label: t('screen.decks'), onBack: () => run('nav.decks.open') }} />
      )}
      <DeckHeader deck={deck} phone={phone} />
      <MetricStrip columns={4} padding="snug">
        {figures.map(([value, label, tone], i) => (
          <Metric
            key={i}
            look="cell"
            size="title"
            tone={tone}
            label={label}
            value={value === undefined ? '–' : format.number(value)}
          />
        ))}
      </MetricStrip>
      <div className="flex gap-2">
        <Button
          className="flex-1"
          onClick={() => void startReview({ scope: { kind: 'deck', deckId } })}
        >
          <Play className="size-4 fill-current" />
          {t('decks.study')}
        </Button>
        <Button
          variant="outline"
          className="flex-1"
          onClick={() => run('nav.browse.open', { query: queryTerm('deck', deck.path) })}
        >
          {t(phone ? 'decks.cards' : 'decks.browse')}
        </Button>
      </div>
      <DeckTopics deck={deck} phone={phone} />
      <DeckNoteTypes noteTypes={deck.noteTypes} phone={phone} />
      <Section title={t('decks.preset')} heading="label">
        <PresetPicker deckId={deckId} presetId={deck.presetId} />
      </Section>
      <Section title={t('decks.settings')} heading="label">
        <DeckStudySettings
          deckId={deckId}
          settings={deck.settings as Own}
          effective={deck.effective}
        />
      </Section>
    </>
  )
  return phone ? (
    <Page layout="phone" top="tight">
      {body}
    </Page>
  ) : (
    <Panel pad="normal">{body}</Panel>
  )
}
