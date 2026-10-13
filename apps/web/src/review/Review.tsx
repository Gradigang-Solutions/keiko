import { flagColors, PREVIEW_DELAYS, type FlagColor, type ReviewRating } from '@keiko/core'
import { createUuidV7Ids } from '@keiko/core'
import { Button } from '@keiko/ui-web/components/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@keiko/ui-web/components/dropdown-menu'
import { Input } from '@keiko/ui-web/components/input'
import { Kbd } from '@keiko/ui-web/components/kbd'
import { Label } from '@keiko/ui-web/components/label'
import { Shortcut } from '@keiko/ui-web/components/shortcut'
import { cn } from 'cn'
import { ArrowLeft, Flag, MoreHorizontal } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useDevice } from '../deviceContext'
import { reportFailure } from '../errors'
import { useFormat } from '../format'
import { useT } from '../language'
import { useMinute, useQuery, useRead } from '../read'
import { useKeyboard, useScreenKeys } from '../shortcuts'
import { CardInfo } from '../editor/CardEditor'
import { Face, useCardFaces } from './CardFace'
import { SessionComplete } from './SessionComplete'

const reviewIds = createUuidV7Ids()

/** The class the review card's scoped styles name. */
const SCOPE = 'review-card'

/** Flag colours as dots, matching Anki's flag colours. */
export const flagDots: Record<FlagColor, string> = {
  red: '#D9483B',
  orange: '#E8862A',
  green: '#3E9B5E',
  blue: '#3A78D6',
  pink: '#D6559C',
  turquoise: '#2BA9A9',
  purple: '#8A55C9',
}

const ratingColors: Record<ReviewRating, string> = {
  again: 'text-red',
  hard: 'text-brown',
  good: 'text-brand-text',
  easy: 'text-green',
}

/**
 * The study session (02): a focus mode over the whole window. Shows the session's current card,
 * or how it ended once it has.
 */
export function ReviewScreen({ sessionId }: { sessionId: string }) {
  useKeyboard()
  // Read again each minute: a learning card comes back when its step is due.
  const minute = useMinute()
  const current = useQuery('review.current.get', undefined, [minute])
  if (current === undefined) return <div className="h-screen bg-paper" />
  if (current?.sessionId === sessionId && current.cardId) {
    return <Studying current={{ ...current, cardId: current.cardId }} />
  }
  const forNow = current?.sessionId === sessionId ? (current.nextDueAt ?? null) : null
  return (
    <SessionComplete
      sessionId={sessionId}
      open={current?.sessionId === sessionId}
      nextDueAt={forNow}
    />
  )
}

interface Current {
  sessionId: string
  cardId: string
  revealed: boolean
  done: number
  total: number
  custom?: { reschedule: boolean } | undefined
}

/** One card at a time: its question, then its answer and the grades. */
function Studying({ current }: { current: Current }) {
  const t = useT()
  const { bus } = useDevice()
  const { sessionId, cardId, revealed, done, total } = current
  const reschedule = current.custom?.reschedule ?? true
  const faces = useCardFaces(cardId, SCOPE)

  // Each showing of a card: a review id for its grade (a double press grades once), and when
  // it was shown and revealed.
  const showing = `${cardId}:${done}`
  const [shown, setShown] = useState({ showing, reviewId: reviewIds.next(), at: Date.now() })
  const revealedAt = useRef<number | null>(null)
  if (shown.showing !== showing) {
    setShown({ showing, reviewId: reviewIds.next(), at: Date.now() })
    revealedAt.current = null
  }
  const busy = useRef(false)

  const run = async (work: () => Promise<unknown>) => {
    if (busy.current) return
    busy.current = true
    try {
      await work()
    } catch (error) {
      reportFailure(t, error)
    } finally {
      busy.current = false
    }
  }
  const reveal = () =>
    run(async () => {
      revealedAt.current ??= Date.now()
      await bus.execute('review.reveal', { sessionId, cardId })
    })
  const grade = (rating: ReviewRating) => {
    if (!revealed) return
    void run(() => {
      const now = Date.now()
      return bus.execute('review.grade', {
        sessionId,
        cardId,
        rating,
        reviewId: shown.reviewId,
        durationMs: Math.max(0, now - shown.at),
        revealMs: Math.max(0, (revealedAt.current ?? now) - shown.at),
        ...(reschedule ? {} : { reschedule: false }),
      })
    })
  }
  const end = () =>
    run(async () => {
      await bus.execute('review.end', { sessionId })
      await bus.execute('nav.home.open')
    })

  useScreenKeys(
    'review',
    {
      'review.reveal': () => void reveal(),
      'review.end': () => void end(),
      'ui.cardEditor.open': () =>
        void bus.execute('ui.cardEditor.open', { cardId }).catch(console.error),
    },
    {
      1: () => grade('again'),
      2: () => grade('hard'),
      3: () => grade('good'),
      4: () => grade('easy'),
    },
  )

  return (
    <div className="relative flex h-screen flex-col overflow-hidden bg-paper">
      <SessionBar
        start={
          <button
            type="button"
            onClick={() => void end()}
            className="inline-flex h-8 items-center gap-1.5 rounded-md ps-2 pe-2.5 text-[13px] font-medium text-ink-2 hover:bg-pane"
          >
            <ArrowLeft className="size-4 rtl:-scale-x-100" />
            {t('review.end')}
            <Kbd>Esc</Kbd>
          </button>
        }
        center={<Progress cardId={cardId} done={done} total={total} />}
        end={
          <>
            {!reschedule && <PreviewChip />}
            <MoreMenu cardId={cardId} />
          </>
        }
      />
      <div className="flex-1 overflow-y-auto px-6 pt-10 pb-[132px]">
        <article className="mx-auto flex min-h-[560px] w-full max-w-[640px] flex-col rounded-2xl border border-line bg-surface px-10 pt-7 pb-8 shadow-[0_1px_2px_rgba(20,20,30,0.03),0_12px_32px_rgba(20,20,30,0.04)]">
          <Meta cardId={cardId} />
          {faces === null ? (
            <p className="mt-9 text-[15px] text-ink-3">{t('review.missing')}</p>
          ) : faces ? (
            <>
              <Face
                html={faces.whole && revealed ? faces.back : faces.front}
                scope={SCOPE}
                css={faces.css}
                className="mt-9 font-serif text-[30px] leading-[1.28] font-normal tracking-[-0.012em] text-ink-1"
              />
              {revealed && !faces.whole && (
                <>
                  <div className="mt-7 mb-[22px] flex items-center gap-3">
                    <div className="h-px flex-1 bg-line-soft" />
                    <span className="font-mono text-[11px] tracking-[0.06em] text-ink-4 uppercase">
                      {t('review.answer')}
                    </span>
                    <div className="h-px flex-1 bg-line-soft" />
                  </div>
                  <Face
                    html={faces.back}
                    scope={SCOPE}
                    css={faces.css}
                    className="font-serif text-[20px] leading-[1.5] text-ink-1"
                  />
                </>
              )}
            </>
          ) : null}
          {revealed ? (
            <div className="mt-auto flex gap-2 pt-6">
              <FlagMenu cardId={cardId} />
            </div>
          ) : (
            <p className="mt-auto pt-6 text-center text-[12.5px] text-ink-4">{t('review.hint')}</p>
          )}
        </article>
      </div>
      <div className="absolute inset-x-6 bottom-8">
        <div className="mx-auto max-w-[640px]">
          {revealed ? (
            <Grades cardId={cardId} reschedule={reschedule} onGrade={grade} />
          ) : (
            <button
              type="button"
              onClick={() => void reveal()}
              className="flex h-[60px] w-full items-center justify-center gap-2.5 rounded-lg bg-brand text-[15px] font-medium text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.15),0_2px_6px_rgba(20,30,60,0.18)] hover:brightness-105"
            >
              {t('review.showAnswer')}
              <span className="rounded-[4px] bg-white/20 px-[5px] py-0.5 font-mono text-[11px]">
                Space
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

/** The bar over a session: its start, centre (on the window, whatever the sides hold) and end. */
export function SessionBar({
  start,
  center,
  end,
}: {
  start: ReactNode
  center: ReactNode
  end?: ReactNode
}) {
  return (
    <header className="relative flex h-14 shrink-0 items-center gap-4 border-b border-line-soft bg-paper px-5">
      {start}
      <div className="absolute start-1/2 flex -translate-x-1/2 items-center gap-3.5 rtl:translate-x-1/2">
        {center}
      </div>
      {end && <div className="ms-auto flex items-center gap-1.5">{end}</div>}
    </header>
  )
}

export function PreviewChip() {
  const t = useT()
  return (
    <span className="rounded-md bg-brand-soft px-2 py-1 text-[12px] font-medium text-brand-text">
      {t('review.preview')}
    </span>
  )
}

/** The current card's deck, and how far the session has come. */
function Progress({ cardId, done, total }: { cardId: string; done: number; total: number }) {
  const t = useT()
  const format = useFormat()
  const deck = useRead(
    async ({ synced }) => {
      const card = await synced.get('cards', cardId)
      return card ? ((await synced.get('decks', card.deckId))?.name ?? null) : null
    },
    [cardId],
  )
  return (
    <>
      {deck && (
        <span dir="auto" className="max-w-[240px] truncate text-[13px] text-ink-3">
          {deck}
        </span>
      )}
      <div className="h-1 w-40 overflow-hidden rounded bg-line-soft">
        <div
          className="h-full bg-brand transition-[width]"
          style={{ width: `${total ? (100 * done) / total : 0}%` }}
        />
      </div>
      <span dir="ltr" className="font-mono text-[12px] text-ink-3">
        {t('review.progress', { done: format.number(done), total: format.number(total) })}
      </span>
    </>
  )
}

/** The card's state, and how long since it was last seen. */
function Meta({ cardId }: { cardId: string }) {
  const t = useT()
  const format = useFormat()
  const meta = useRead(
    async ({ synced }) => {
      const schedule = await synced.get('schedules', cardId)
      const reviews = await synced.where('reviews', 'cardId', cardId)
      let last: number | null = null
      for (const review of reviews) if (last === null || review.at > last) last = review.at
      return { state: schedule?.state?.state ?? 'new', last }
    },
    [cardId],
  )
  if (!meta) return <div className="h-4" />
  return (
    <div className="font-mono text-[11.5px] text-ink-4 uppercase">
      {t(`review.state.${meta.state}`)}
      {meta.last !== null && (
        <> · {t('review.lastSeen', { ago: format.ago(meta.last, Date.now()) })}</>
      )}
    </div>
  )
}

/** The four grades, with when each brings the card back (setting: Show next interval). */
function Grades({
  cardId,
  reschedule,
  onGrade,
}: {
  cardId: string
  reschedule: boolean
  onGrade: (rating: ReviewRating) => void
}) {
  const t = useT()
  const format = useFormat()
  const show = useRead(({ settings }) => settings.get('review.showIntervals'), [])
  const intervals = useQuery('review.intervals.get', { cardId })
  // A preview brings Again and Hard back after a short delay; Good and Easy end the card.
  const next: Record<ReviewRating, string | null> | undefined = !reschedule
    ? {
        again: format.interval(PREVIEW_DELAYS.again / 86_400_000),
        hard: format.interval(PREVIEW_DELAYS.hard / 86_400_000),
        good: t('review.ends'),
        easy: t('review.ends'),
      }
    : intervals && {
        again: format.interval(intervals.again),
        hard: format.interval(intervals.hard),
        good: format.interval(intervals.good),
        easy: format.interval(intervals.easy),
      }
  const ratings: ReviewRating[] = ['again', 'hard', 'good', 'easy']
  return (
    <div className="grid grid-cols-4 gap-2">
      {ratings.map((rating, i) => (
        <button
          key={rating}
          type="button"
          onClick={() => onGrade(rating)}
          className="flex h-[60px] flex-col items-center justify-center gap-1 rounded-lg border border-line bg-surface shadow-[0_1px_2px_rgba(20,20,30,0.04)] hover:bg-pane"
        >
          <span className={cn('flex items-center gap-2 text-sm font-medium', ratingColors[rating])}>
            {t(`review.rating.${rating}`)}
            <Kbd>{i + 1}</Kbd>
          </span>
          {show !== false && (
            <span className="font-mono text-[11.5px] text-ink-4">{next?.[rating] ?? ' '}</span>
          )}
        </button>
      ))}
    </div>
  )
}

/**
 * A closed menu leaves focus on the page, not on its button: Space then shows the answer
 * instead of opening the menu again.
 */
const keepKeysOnCard = (event: Event) => event.preventDefault()

/** The card's flag: one of seven colours, or none. */
function FlagMenu({ cardId }: { cardId: string }) {
  const t = useT()
  const { bus } = useDevice()
  const flag = useRead(
    async ({ synced }) => (await synced.get('cards', cardId))?.flag ?? null,
    [cardId],
  )
  const set = (value: FlagColor | null) =>
    bus
      .execute('card.flag', { cardIds: [cardId], flag: value })
      .catch((e: unknown) => reportFailure(t, e))
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={t('review.flagCard')}
          className="ms-auto flex size-[30px] items-center justify-center rounded-md text-ink-3 hover:bg-pane"
        >
          <Flag
            className="size-4"
            style={flag ? { color: flagDots[flag], fill: flagDots[flag] } : undefined}
          />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" onCloseAutoFocus={keepKeysOnCard}>
        <FlagItems current={flag ?? null} onSet={set} />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function FlagItems({
  current,
  onSet,
}: {
  current: FlagColor | null
  onSet: (flag: FlagColor | null) => void
}) {
  const t = useT()
  return (
    <>
      {flagColors.map((color) => (
        <DropdownMenuItem key={color} onSelect={() => onSet(color)}>
          <span className="size-2.5 rounded-full" style={{ background: flagDots[color] }} />
          {t(`flag.${color}`)}
        </DropdownMenuItem>
      ))}
      {current && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => onSet(null)}>{t('review.unflag')}</DropdownMenuItem>
        </>
      )}
    </>
  )
}

/** Anki's reviewer More menu, for the card on show. */
function MoreMenu({ cardId }: { cardId: string }) {
  const t = useT()
  const { bus, store } = useDevice()
  const [dueDate, setDueDate] = useState(false)
  const [info, setInfo] = useState(false)
  const card = useRead(async ({ synced }) => (await synced.get('cards', cardId)) ?? null, [cardId])
  /** The live cards of the card's note, for burying or suspending the whole note. */
  const noteCardIds = async (noteId: string) =>
    (await store.where('cards', 'noteId', noteId)).filter((c) => !c.deleted).map((c) => c.id)
  const fail = (error: unknown) => reportFailure(t, error)
  const forNote = async (id: 'card.bury' | 'card.suspend') => {
    if (!card) return
    await bus.execute(id, { cardIds: await noteCardIds(card.noteId) }).catch(fail)
  }
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={t('review.more')}
            className="flex size-8 items-center justify-center rounded-md text-ink-3 hover:bg-pane"
          >
            <MoreHorizontal className="size-4" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-48" onCloseAutoFocus={keepKeysOnCard}>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>{t('review.flagCard')}</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <FlagItems
                current={card?.flag ?? null}
                onSet={(flag) =>
                  void bus.execute('card.flag', { cardIds: [cardId], flag }).catch(fail)
                }
              />
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={() => void bus.execute('card.bury', { cardIds: [cardId] }).catch(fail)}
          >
            {t('review.buryCard')}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void forNote('card.bury')}>
            {t('review.buryNote')}
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => void bus.execute('card.suspend', { cardIds: [cardId] }).catch(fail)}
          >
            {t('review.suspendCard')}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void forNote('card.suspend')}>
            {t('review.suspendNote')}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={() => void bus.execute('card.forget', { cardIds: [cardId] }).catch(fail)}
          >
            {t('review.forget')}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setDueDate(true)}>
            {t('review.dueDate')}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setInfo(true)}>{t('editor.info')}</DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => void bus.execute('ui.cardEditor.open', { cardId }).catch(fail)}
          >
            {t('review.edit')}
            <Shortcut keys="Mod+E" className="ms-auto" />
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => void bus.execute('app.undo').catch(fail)}>
            {t('review.undo')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <DueDateDialog cardId={cardId} open={dueDate} onOpenChange={setDueDate} />
      <Dialog open={info} onOpenChange={setInfo}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('editor.info')}</DialogTitle>
          </DialogHeader>
          <CardInfo cardId={cardId} />
        </DialogContent>
      </Dialog>
    </>
  )
}

const pad = (n: number) => String(n).padStart(2, '0')

/** A local date as `YYYY-MM-DD`, `days` from today. */
function localDay(days: number): string {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** Set due date: the card becomes a review card due on the day chosen (today or later). */
function DueDateDialog({
  cardId,
  open,
  onOpenChange,
}: {
  cardId: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const t = useT()
  const { bus } = useDevice()
  const [day, setDay] = useState(() => localDay(1))
  useEffect(() => {
    if (open) setDay(localDay(1))
  }, [open])
  const submit = () => {
    if (!day) return
    bus
      .execute('card.dueDate.set', { cardIds: [cardId], day })
      .then(() => onOpenChange(false))
      .catch((error: unknown) => reportFailure(t, error))
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{t('review.dueDateTitle')}</DialogTitle>
          <DialogDescription>{t('review.dueDateBody')}</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
          className="flex flex-col gap-2"
        >
          <Label htmlFor="due-day">{t('review.dueDateDay')}</Label>
          <Input
            id="due-day"
            type="date"
            min={localDay(0)}
            value={day}
            onChange={(event) => setDay(event.target.value)}
          />
          <DialogFooter className="mt-2">
            <Button type="submit">{t('review.dueDateSet')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
