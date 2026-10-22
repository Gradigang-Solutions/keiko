import type { MessageKey } from '@keiko/i18n'
import {
  Check,
  History,
  Image as ImageIcon,
  Layers,
  RectangleVertical,
  StickyNote,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { DialogActions } from '@/shared/ui/dialogs/DialogActions'
import { ListRow } from '@/shared/ui/rows/ListRow'
import { useRunAndClose } from '@/shared/hooks/device/useRun'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useQuery } from '@/shared/hooks/read/useQuery'

export function DoneStep({ importId, onClose }: { importId: string; onClose: () => void }) {
  const t = useT()
  const format = useFormat()
  const go = useRunAndClose(onClose)
  const row = useQuery('import.get', { importId })
  if (!row) return null
  const { done, created } = row
  const figures: { key: string; count: number; label: MessageKey; icon: ReactNode }[] = [
    { key: 'decks', count: created.decks.length, label: 'import.figureDecks', icon: <Layers /> },
    { key: 'notes', count: done.notes, label: 'import.figureNotes', icon: <StickyNote /> },
    {
      key: 'cards',
      count: done.cards,
      label: 'import.figureCards',
      icon: <RectangleVertical />,
    },
    { key: 'reviews', count: done.reviews, label: 'import.figureReviews', icon: <History /> },
    { key: 'media', count: done.media, label: 'import.figureMedia', icon: <ImageIcon /> },
  ]
  return (
    <div className="flex flex-col gap-4 text-body">
      <p className="flex items-center gap-2 font-medium text-green">
        <Check className="size-4" />
        {t('import.finished', { name: row.name })}
      </p>
      <dl className="flex flex-col rounded-lg border border-line-soft bg-pane">
        {figures.map((figure) => (
          <ListRow key={figure.key} className="flex items-center gap-2.5 px-3 py-2">
            <dt className="flex min-w-0 flex-1 items-center gap-2.5 text-ink-2 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-ink-4">
              {figure.icon}
              {t(figure.label, { count: figure.count })}
            </dt>
            <dd className="font-mono text-body font-medium text-ink-1">
              {format.number(figure.count)}
            </dd>
          </ListRow>
        ))}
      </dl>
      <DialogActions
        onCancel={onClose}
        cancel={t('import.done')}
        action={t('import.goToDecks')}
        onAction={() => go('nav.decks.open')}
      />
    </div>
  )
}
