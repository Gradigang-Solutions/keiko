import { Button } from '@keiko/ui-web/components/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@keiko/ui-web/components/dropdown-menu'
import { cn } from '@keiko/ui-web/lib/utils'
import { Check, MoreHorizontal } from 'lucide-react'
import { useState } from 'react'
import { IconButton } from '@/shared/ui/buttons/IconButton'
import { ListRow } from '@/shared/ui/rows/ListRow'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure, useRun } from '@/shared/hooks/device/useRun'
import { useOpenWork } from '@/shared/hooks/screen/useOpenWork'
import { useT } from '@/shared/hooks/i18n/useT'
import type { Highlight } from '../../hooks/useHighlights'

export function HighlightItem({
  highlight: h,
  active,
  editing,
  onEditing,
  onShow,
  onMakeCard,
}: {
  highlight: Highlight
  active: boolean
  editing: boolean
  onEditing: (editing: boolean) => void
  onShow: () => void
  onMakeCard: () => void
}) {
  const t = useT()
  const run = useRun()
  return (
    <ListRow as="li" className={cn('px-4 py-3', active && 'bg-pane/70')}>
      <div className="flex items-start gap-2">
        <button
          type="button"
          dir="auto"
          className="min-w-0 flex-1 border-s-[3px] border-[rgb(250_210_80)] ps-3 text-start font-serif text-lead leading-[1.45] text-ink-1"
          onClick={onShow}
        >
          {h.text}
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <IconButton label={t('doc.highlightActions')} size="sm">
              <MoreHorizontal />
            </IconButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => onEditing(true)}>
              {h.note ? t('doc.editNote') : t('doc.addNote')}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onMakeCard}>{t('doc.makeCard')}</DropdownMenuItem>
            <DropdownMenuItem
              className="text-red"
              onSelect={() => run('doc.highlight.delete', { highlightId: h.id })}
            >
              {t('doc.removeHighlight')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {editing ? (
        <NoteForm highlight={h} onDone={() => onEditing(false)} />
      ) : (
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 ps-3.75 text-meta text-ink-4">
          <span>{t('doc.pageShort', { page: h.page })}</span>
          {h.note && (
            <span dir="auto" className="text-ink-3">
              · {h.note}
            </span>
          )}
          {h.cardIds.length > 0 && (
            <span className="flex items-center gap-1 text-green">
              <Check className="size-3" />
              {t('doc.cardMade')}
            </span>
          )}
        </div>
      )}
    </ListRow>
  )
}

function NoteForm({ highlight, onDone }: { highlight: Highlight; onDone: () => void }) {
  const t = useT()
  const { bus } = useDevice()
  const [note, setNote] = useState(highlight.note ?? '')
  useOpenWork(true)
  return (
    <form
      className="mt-2 flex flex-col gap-2 ps-3.75"
      onSubmit={(event) => {
        event.preventDefault()
        bus
          .execute('doc.highlight.update', { highlightId: highlight.id, note })
          .then(onDone)
          .catch((error: unknown) => reportFailure(t, error))
      }}
    >
      <textarea
        dir="auto"
        // react-doctor-disable-next-line react-doctor/no-autofocus -- the user just opened this field
        autoFocus
        aria-label={t(highlight.note ? 'doc.editNote' : 'doc.addNote')}
        rows={2}
        value={note}
        className="rounded-md border border-line bg-surface px-2 py-1.5 text-ui outline-none focus:border-brand/60"
        onChange={(event) => setNote(event.target.value)}
      />
      <div className="flex justify-end gap-2">
        <Button type="button" size="sm" variant="ghost" onClick={onDone}>
          {t('dialog.cancel')}
        </Button>
        <Button type="submit" size="sm">
          {t('editor.save')}
        </Button>
      </div>
    </form>
  )
}
