import { Play } from 'lucide-react'
import { useT } from '@/lib/i18n/useT'
import { useStartReview } from '@/features/review'
import { IconButton } from '@/components/buttons/IconButton'

/** The play button at the end of a deck row; `framed` draws it as a bordered square. */
export function StudyDeckButton({
  deck,
  framed = false,
}: {
  deck: { id: string; name: string }
  framed?: boolean
}) {
  const t = useT()
  const startReview = useStartReview()
  const label = t('home.studyDeck', { deck: deck.name })
  const study = (event: { stopPropagation: () => void }) => {
    event.stopPropagation()
    void startReview({ scope: { kind: 'deck', deckId: deck.id } })
  }
  if (!framed) {
    return (
      <IconButton label={label} tone="normal" onClick={study}>
        <Play className="size-3.5" />
      </IconButton>
    )
  }
  return (
    <button
      type="button"
      aria-label={label}
      className="flex size-[30px] items-center justify-center rounded-lg border border-line bg-surface text-ink-2 hover:bg-pane"
      onClick={study}
    >
      <Play className="size-3.5" />
    </button>
  )
}
