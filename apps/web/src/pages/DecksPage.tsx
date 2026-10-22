import { useParams } from '@tanstack/react-router'
import { EmptyNote } from '@/components/feedback/EmptyNote'
import { Page } from '@/components/page/Page'
import { PageHeader } from '@/components/page/PageHeader'
import { PanelColumn } from '@/components/panel/PanelColumn'
import { PanelRow } from '@/components/panel/PanelRow'
import { DeckDetail, DeckList, useDeckSelection } from '@/features/decks'
import { useT } from '@/lib/i18n/useT'
import { usePhone } from '@/lib/screen/usePhone'

export function DecksPage() {
  const { deckId } = useParams({ strict: false }) as { deckId?: string }
  const t = useT()
  const phone = usePhone()
  const selection = useDeckSelection(deckId ?? null)
  if (!selection) return null
  // On phone a deck takes the screen; the list stays mounted, hidden, so it keeps its filter.
  const deckOnly = phone && deckId ? deckId : null
  return (
    <>
      {deckOnly && <DeckDetail deckId={deckOnly} phone />}
      <Page className={deckOnly ? 'hidden' : ''}>
        {phone && <PageHeader title={t('screen.decks')} />}
        <PanelRow align="start">
          <PanelColumn grow={2} basis={560}>
            <DeckList selected={selection.selected} />
          </PanelColumn>
          {!phone && (
            <PanelColumn basis={340} min>
              {selection.selected ? (
                <DeckDetail deckId={selection.selected} phone={false} />
              ) : (
                <EmptyNote dashed space="roomy">
                  {t('decks.none')}
                </EmptyNote>
              )}
            </PanelColumn>
          )}
        </PanelRow>
      </Page>
    </>
  )
}
