import { queryTerm } from '@keiko/core'
import { Button } from '@keiko/ui-web/components/button'
import { Play } from 'lucide-react'
import { useRun } from '@/shared/hooks/device/useRun'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useMinute } from '@/shared/hooks/read/useMinute'
import { useQueryOrNull } from '@/shared/hooks/read/useQuery'
import { useStartReview } from '@/features/review'
import { AddButton } from '@/shared/ui/buttons/AddButton'
import { PhoneBar } from '@/shared/ui/PhoneBar'
import { EmptyNote } from '@/shared/ui/feedback/EmptyNote'
import { Metric } from '@/shared/ui/figures/Metric'
import { MetricStrip } from '@/shared/ui/figures/MetricStrip'
import { Page } from '@/shared/ui/page/Page'
import { Panel } from '@/shared/ui/panel/Panel'
import { Section } from '@/shared/ui/panel/Section'
import { DeckStudySettings } from '../DeckStudySettings'
import { PresetPicker } from '../PresetPicker'
import type { Own } from '@/features/decks'
import { useDeckToday } from '../../hooks/useDeckToday'
import { DeckHeader } from './DeckHeader'
import { DeckNoteTypes } from './DeckNoteTypes'
import { DeckTopics } from './DeckTopics'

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
        <PhoneBar
          back={{ label: t('screen.decks'), onBack: () => run('nav.decks.open') }}
          actions={
            <AddButton
              label={t('shell.newCard')}
              onClick={() => run('ui.newCard.open', { deckId })}
            />
          }
        />
      )}
      <DeckHeader deck={deck} phone={phone} />
      <MetricStrip columns={4} padding="snug">
        {figures.map(([value, label, tone]) => (
          <Metric
            key={label}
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
          key={deckId}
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
