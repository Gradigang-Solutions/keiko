import { useParams } from '@tanstack/react-router'
import { EmptyNote } from '@/shared/ui/feedback/EmptyNote'
import { Page } from '@/shared/ui/page/Page'
import { PageHeader } from '@/shared/ui/page/PageHeader'
import { PanelColumn } from '@/shared/ui/panel/PanelColumn'
import { PanelRow } from '@/shared/ui/panel/PanelRow'
import { DeckDetail } from './components/detail/DeckDetail'
import { DeckList } from './components/list/DeckList'
import { useDeckSelection } from './hooks/useDeckSelection'
import { useT } from '@/shared/hooks/i18n/useT'
import { usePhone } from '@/shared/hooks/usePhone'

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
