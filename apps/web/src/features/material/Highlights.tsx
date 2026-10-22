import { Button } from '@keiko/ui-web/components/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@keiko/ui-web/components/dropdown-menu'
import { Kbd } from '@keiko/ui-web/components/kbd'
import { toast } from '@keiko/ui-web/components/sonner'
import { cn } from 'cn'
import { Check, Highlighter, MoreHorizontal, Plus, Sparkle } from 'lucide-react'
import { useState } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure, useRun } from '@/lib/errors'
import { useT } from '@/lib/language'
import { useQuery } from '@/lib/read'

export type Highlight = NonNullable<ReturnType<typeof useHighlights>>[number]

export const useHighlights = (materialId: string) => useQuery('doc.highlight.list', { materialId })

export function DraftCards({ materialId }: { materialId: string }) {
  const t = useT()
  const { bus } = useDevice()
  const run = useRun()
  const [busy, setBusy] = useState(false)
  const draft = () => {
    setBusy(true)
    const note = toast.loading(t('doc.drafting'))
    bus
      .execute('ai.card.draftFromHighlights', { materialId })
      .then((result) =>
        result.proposalId
          ? toast.success(t('doc.draftedCards'), {
              id: note,
              action: {
                label: t('doc.reviewDrafted'),
                onClick: () => run('ui.pendingChanges.open'),
              },
            })
          : toast(t('doc.draftedNone'), { id: note }),
      )
      .catch((error: unknown) => {
        toast.dismiss(note)
        reportFailure(t, error)
      })
      .finally(() => setBusy(false))
  }
  return (
    <div className="border-t border-line-soft px-4 py-3">
      <Button variant="outline" size="sm" className="w-full" disabled={busy} onClick={draft}>
        <Sparkle className="text-brand-text" />
        <span className={cn(busy && 'ai-shimmer')}>{t('doc.draftCards')}</span>
      </Button>
    </div>
  )
}

export function SelectionMenu({
  x,
  y,
  phone,
  onHighlight,
  onMakeCard,
  onExplain,
}: {
  x: number
  y: number
  phone: boolean
  onHighlight: () => void
  onMakeCard: () => void
  onExplain?: () => void
}) {
  const t = useT()
  return (
    <div
      role="toolbar"
      aria-label={t('doc.selection')}
      className={cn(
        'absolute z-10 flex -translate-x-1/2 -translate-y-full gap-0.5 rounded-lg p-1 shadow-lg',
        phone ? 'bg-ink-1 text-paper' : 'border border-line bg-surface',
      )}
      style={{ left: x, top: y - 8 }}
      // Keeps the selection while a button is pressed.
      onPointerDown={(event) => event.preventDefault()}
      onPointerUp={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        className={cn(
          'flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[13px]',
          phone ? 'hover:bg-white/10' : 'hover:bg-pane',
        )}
        onClick={onHighlight}
      >
        <span className="size-2.5 rounded-[3px] bg-[rgb(250_210_80)]" />
        {t('doc.highlight')}
        {!phone && <Kbd>H</Kbd>}
      </button>
      <button
        type="button"
        className={cn(
          'flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[13px]',
          phone ? 'hover:bg-white/10' : 'hover:bg-pane',
        )}
        onClick={onMakeCard}
      >
        <Plus className="size-3.5" />
        {t('doc.makeCard')}
      </button>
      {onExplain && (
        <button
          type="button"
          className={cn(
            'flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[13px]',
            phone ? 'hover:bg-white/10' : 'hover:bg-pane',
          )}
          onClick={onExplain}
        >
          <Sparkle className={cn('size-3.5', !phone && 'text-brand-text')} />
          {t('doc.explain')}
        </button>
      )}
    </div>
  )
}

export function HighlightList({
  highlights,
  active,
  onShow,
  onMakeCard,
}: {
  highlights: readonly Highlight[]
  active: string | null
  onShow: (highlight: Highlight) => void
  onMakeCard: (highlight: Highlight) => void
}) {
  const t = useT()
  const { bus } = useDevice()
  const run = useRun()
  const [editing, setEditing] = useState<{ id: string; note: string } | null>(null)
  if (highlights.length === 0) {
    return (
      <p className="flex items-start gap-2 px-4 py-6 text-[13px] text-ink-4">
        <Highlighter className="mt-0.5 size-4 shrink-0" />
        {t('doc.noHighlights')}
      </p>
    )
  }
  return (
    <ul>
      {highlights.map((h) => (
        <li
          key={h.id}
          className={cn('border-b border-line-soft px-4 py-3', h.id === active && 'bg-pane/70')}
        >
          <div className="flex items-start gap-2">
            <button
              type="button"
              dir="auto"
              className="min-w-0 flex-1 border-s-[3px] border-[rgb(250_210_80)] ps-3 text-start font-serif text-[15px] leading-[1.45] text-ink-1"
              onClick={() => onShow(h)}
            >
              {h.text}
            </button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label={t('doc.highlightActions')}
                  className="flex size-7 shrink-0 items-center justify-center rounded-md text-ink-4 hover:bg-pane"
                >
                  <MoreHorizontal className="size-4" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => setEditing({ id: h.id, note: h.note ?? '' })}>
                  {h.note ? t('doc.editNote') : t('doc.addNote')}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onMakeCard(h)}>
                  {t('doc.makeCard')}
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="text-red"
                  onSelect={() => run('doc.highlight.delete', { highlightId: h.id })}
                >
                  {t('doc.removeHighlight')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          {editing?.id === h.id ? (
            <form
              className="mt-2 flex flex-col gap-2 ps-[15px]"
              onSubmit={(event) => {
                event.preventDefault()
                bus
                  .execute('doc.highlight.update', { highlightId: h.id, note: editing.note })
                  .then(() => setEditing(null))
                  .catch((error: unknown) => reportFailure(t, error))
              }}
            >
              <textarea
                dir="auto"
                autoFocus
                rows={2}
                value={editing.note}
                className="rounded-md border border-line bg-surface px-2 py-1.5 text-[13px] outline-none focus:border-brand/60"
                onChange={(event) => setEditing({ id: h.id, note: event.target.value })}
              />
              <div className="flex justify-end gap-2">
                <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(null)}>
                  {t('dialog.cancel')}
                </Button>
                <Button type="submit" size="sm">
                  {t('editor.save')}
                </Button>
              </div>
            </form>
          ) : (
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 ps-[15px] text-[12px] text-ink-4">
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
        </li>
      ))}
    </ul>
  )
}
