import { CommandKeys } from '@/components/CommandKeys'
import { type FlagColor, flagColors, type ReviewRating } from '@keiko/core'
import { createUuidV7Ids } from '@keiko/core'
import { CommandError, explanationOf, fixReasons, type CommandId } from '@keiko/commands'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@keiko/ui-web/components/dialog'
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
import { Kbd } from '@keiko/ui-web/components/kbd'
import { toast } from '@keiko/ui-web/components/sonner'
import { cn } from 'cn'
import { ArrowLeft, BookOpen, Flag, MoreHorizontal, Sparkle, X } from 'lucide-react'
import { createContext, type ReactNode, useContext, useRef, useState } from 'react'
import { useUiAction } from '@/lib/actions'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { useMinute, useQueries, useQuery, useSettingValue } from '@/lib/read'
import { usePhone } from '@/lib/phone'
import { useKeyboard, useScreenKeys } from '@/lib/shortcuts'
import { ExplainPanel, Explanation } from '@/features/ai'
import { CardInfo, DueDateDialog } from '@/features/editor'
import { CardPreload, Face, useCardFaces } from '@/components/CardFace'
import { useAutoplay } from './autoplay'
import { MaterialPanel } from './MaterialPanel'
import { SessionComplete } from './SessionComplete'
import { flagDots } from '@/components/flags'

const reviewIds = createUuidV7Ids()

/** The class the review card's scoped styles name. */
const SCOPE = 'review-card'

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
  if (current === undefined) return <div className="h-dvh bg-paper" />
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
  /** The next cards, read ahead. */
  upcoming?: string[] | undefined
}

type Panel = 'material' | 'explain'

/** A session bar button opening a panel: pressed while it's open; an icon alone on a phone. */
function PanelToggle({
  pressed,
  icon,
  label,
  command,
  phone,
  onClick,
}: {
  pressed: boolean
  icon: ReactNode
  label: string
  /** The command its key runs: the hint shows the key it's bound to. */
  command: CommandId
  phone: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={phone ? label : undefined}
      onClick={onClick}
      className={cn(
        'inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-[13px] font-medium text-ink-2 hover:bg-pane [&>svg]:size-4',
        pressed && 'bg-brand-soft text-brand-text hover:bg-brand-soft',
      )}
    >
      {icon}
      {!phone && (
        <>
          {label}
          <CommandKeys id={command} />
        </>
      )}
    </button>
  )
}

/** A session's undo scope: the steps Review's Undo takes back (`app.undo`'s `scope`). */
const undoScopeOf = (sessionId: string) => `review:${sessionId}`

/** The session's undo scope and Review's Undo, for the card's menus. */
const ReviewUndo = createContext<{ undoScope: string; undo: () => void } | null>(null)

/** The options a step taken in Review runs with: undone by Review's Undo. */
function useReviewStep() {
  const scope = useContext(ReviewUndo)
  return scope ? { undoScope: scope.undoScope } : {}
}

/** One card at a time: its question, then its answer and the grades. */
function Studying({ current }: { current: Current }) {
  const t = useT()
  const { bus } = useDevice()
  const { sessionId, cardId, revealed, done, total } = current
  const undoScope = undoScopeOf(sessionId)
  const reschedule = current.custom?.reschedule ?? true
  const faces = useCardFaces(cardId, SCOPE)
  const phone = usePhone()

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
  // Material or Explain: following the card shown, or the card just forgotten (after Again).
  const [panel, setPanel] = useState<{ kind: Panel; cardId: string | null } | null>(null)
  const togglePanel = (kind: Panel) =>
    setPanel((open) => (open?.kind === kind ? null : { kind, cardId: null }))
  // With AI off, nothing of it shows (02 §8).
  const ai = useSettingValue('ai.enabled') === true
  const panelCardId = panel?.cardId ?? cardId
  // The panel opens on its own: nothing is sent until the user asks (a card explained already
  // shows its explanation). Asked again, the explanation kept shows, with no request.
  const explain = () =>
    void bus
      .execute('ai.card.explain', { cardId: panelCardId })
      .catch((error: unknown) => reportFailure(t, error))
  const toggleExplain = () => togglePanel('explain')
  useUiAction('review.panel.set', ({ panel: kind }) =>
    kind === 'explain' ? ai && toggleExplain() : togglePanel(kind),
  )
  useUiAction('review.panel.close', () => setPanel(null))
  const openOnAgain = useQuery('settings.get', { section: 'review' })?.[
    'review.openMaterialOnAgain'
  ]
  const questionRef = useRef<HTMLDivElement>(null)
  const answerRef = useRef<HTMLDivElement>(null)
  useAutoplay({
    // The device's setting, unless the card's note type keeps its sounds for their button.
    enabled: (useSettingValue('review.autoplayAudio') ?? true) && faces?.autoplay !== false,
    showing,
    revealed,
    question: questionRef,
    answer: answerRef,
    html: faces ? `${faces.front}${revealed ? faces.back : ''}` : '',
  })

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
    if (rating === 'again' && openOnAgain === true) setPanel({ kind: 'material', cardId })
    void run(() => {
      const now = Date.now()
      return bus.execute(
        'review.grade',
        {
          sessionId,
          cardId,
          rating,
          reviewId: shown.reviewId,
          durationMs: Math.max(0, now - shown.at),
          revealMs: Math.max(0, (revealedAt.current ?? now) - shown.at),
          ...(reschedule ? {} : { reschedule: false }),
        },
        { undoScope },
      )
    })
  }
  const end = () =>
    run(async () => {
      await bus.execute('review.end', { sessionId })
      await bus.execute('nav.home.open')
    })

  /**
   * Review's own Undo (⌘Z, Backspace, ⋯): a revealed card's answer is hidden; else the session's
   * last step (a grade, a flag, a bury…) goes back, its card shown again. Never a change made
   * elsewhere: with nothing of the session left, it does nothing.
   */
  const undo = () => {
    if (revealed) {
      void run(() => bus.execute('review.answer.hide', { sessionId, cardId }))
      return
    }
    void bus.execute('app.undo', { scope: undoScope }).catch((error: unknown) => {
      if (error instanceof CommandError && error.code === 'unavailable') return
      reportFailure(t, error)
    })
  }
  useScreenKeys(
    'review',
    {
      // Shown, the answer's key grades Good (3), as in Anki.
      'review.reveal': () => (revealed ? grade('good') : void reveal()),
      // Esc closes the panel first, then ends the session.
      'review.end': () => (panel ? setPanel(null) : void end()),
      'ui.review.panel.set': () => togglePanel('material'),
      ...(ai ? { 'ai.card.explain': toggleExplain } : {}),
      'ui.cardEditor.open': () =>
        void bus.execute('ui.cardEditor.open', { cardId }).catch(console.error),
      'app.undo': undo,
    },
    {
      1: () => grade('again'),
      2: () => grade('hard'),
      3: () => grade('good'),
      4: () => grade('easy'),
      // Undo's other key while studying, as in Anki.
      Backspace: undo,
    },
  )

  return (
    <ReviewUndo.Provider value={{ undoScope, undo }}>
      <div className="relative flex h-dvh px-[max(env(safe-area-inset-left),env(safe-area-inset-right))] pt-[env(safe-area-inset-top)] flex-col overflow-hidden bg-paper">
        <SessionBar
          start={
            phone ? (
              <button
                type="button"
                aria-label={t('review.end')}
                onClick={() => void end()}
                className="-ms-2 flex size-9 items-center justify-center rounded-full text-ink-2 hover:bg-pane"
              >
                <X className="size-5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void end()}
                className="inline-flex h-8 items-center gap-1.5 rounded-md ps-2 pe-2.5 text-[13px] font-medium text-ink-2 hover:bg-pane"
              >
                <ArrowLeft className="size-4 rtl:-scale-x-100" />
                {t('review.end')}
                <CommandKeys id="review.end" />
              </button>
            )
          }
          center={<Progress cardId={cardId} done={done} total={total} phone={phone} />}
          end={
            <>
              {!reschedule && <PreviewChip />}
              <PanelToggle
                pressed={panel?.kind === 'material'}
                icon={<BookOpen />}
                label={t('review.material')}
                command="ui.review.panel.set"
                phone={phone}
                onClick={() => togglePanel('material')}
              />
              {ai && (
                <PanelToggle
                  pressed={panel?.kind === 'explain'}
                  icon={<Sparkle />}
                  label={t('review.explain')}
                  command="ai.card.explain"
                  phone={phone}
                  onClick={toggleExplain}
                />
              )}
              <MoreMenu cardId={cardId} ai={ai} />
            </>
          }
        />
        {current.upcoming?.map((id) => (
          <CardPreload key={id} cardId={id} scope={SCOPE} />
        ))}
        {panel?.kind === 'material' && (
          <MaterialPanel cardId={panelCardId} phone={phone} onClose={() => setPanel(null)} />
        )}
        {panel?.kind === 'explain' && ai && (
          <ExplainPanel phone={phone} className="top-14" onClose={() => setPanel(null)}>
            <Explanation
              key={panelCardId}
              chatId={explanationOf(panelCardId)}
              empty={{
                hint: t('review.explainHint'),
                action: t('review.explainThisCard'),
                onAction: explain,
              }}
            />
          </ExplainPanel>
        )}
        <div
          className={cn(
            'flex-1 overflow-y-auto',
            phone ? 'px-3 pt-3 pb-[96px]' : 'px-6 pt-10 pb-[132px]',
          )}
          // A phone reveals with a tap anywhere (02 §9), but a link or control in the card does its
          // own thing.
          onClick={
            phone && !revealed
              ? (event) => {
                  const target = event.target as HTMLElement
                  if (target.closest('a, button, input, summary, audio, video, label')) return
                  void reveal()
                }
              : undefined
          }
        >
          <article
            className={cn(
              'mx-auto flex w-full max-w-[640px] flex-col border border-line bg-review-card shadow-[0_1px_2px_rgba(20,20,30,0.03),0_12px_32px_rgba(20,20,30,0.04)]',
              phone
                ? 'min-h-[500px] rounded-[20px] px-6 pt-6 pb-6'
                : 'min-h-[560px] rounded-2xl px-10 pt-7 pb-8',
            )}
          >
            <Meta cardId={cardId} showing={showing} revealed={revealed} />
            {faces === null ? (
              <p className="mt-9 text-[15px] text-ink-3">{t('review.missing')}</p>
            ) : faces ? (
              <>
                <div
                  ref={questionRef}
                  className={cn((!revealed || faces.whole) && 'flex flex-1 flex-col')}
                >
                  <Face
                    html={faces.whole && revealed ? faces.back : faces.front}
                    scope={SCOPE}
                    css={faces.css}
                    fill={!revealed || faces.whole}
                    className={cn(
                      'card-text leading-[1.28] font-normal tracking-[-0.012em] text-ink-1',
                      phone ? 'mt-6 [--card-size:25px]' : 'mt-9 [--card-size:30px]',
                      // The same space below while it fills the card: content a note type centres
                      // sits in the middle, and plain content keeps its space above.
                      (!revealed || faces.whole) && (phone ? 'mb-6' : 'mb-9'),
                    )}
                  />
                </div>
                {revealed && !faces.whole && (
                  <>
                    <div className="mt-7 mb-[22px] flex items-center gap-3">
                      <div className="h-px flex-1 bg-line-soft" />
                      <span className="font-mono text-[11px] tracking-[0.06em] text-ink-4 uppercase">
                        {t('review.answer')}
                      </span>
                      <div className="h-px flex-1 bg-line-soft" />
                    </div>
                    <div ref={answerRef} className="flex flex-1 flex-col">
                      <Face
                        html={faces.back}
                        scope={SCOPE}
                        css={faces.css}
                        fill
                        className="card-text leading-[1.5] text-ink-1 [--card-size:20px]"
                      />
                    </div>
                  </>
                )}
              </>
            ) : null}
            {revealed ? (
              <div className="mt-auto flex gap-2 pt-6">
                <FlagMenu cardId={cardId} />
              </div>
            ) : (
              <p className="mt-auto pt-6 text-center text-[12.5px] text-ink-4">
                {t(phone ? 'review.tapToReveal' : 'review.hint')}
              </p>
            )}
          </article>
        </div>
        <div
          className={
            phone
              ? 'absolute inset-x-0 bottom-0 bg-paper/95 px-2 pt-2 pb-[max(env(safe-area-inset-bottom),0.5rem)]'
              : 'absolute inset-x-6 bottom-8'
          }
        >
          <div className="mx-auto max-w-[640px]">
            {revealed ? (
              <Grades cardId={cardId} sessionId={sessionId} onGrade={grade} phone={phone} />
            ) : phone ? null : (
              <button
                type="button"
                onClick={() => void reveal()}
                className="flex h-[60px] w-full items-center justify-center gap-2.5 rounded-lg bg-brand text-[15px] font-medium text-on-brand shadow-[inset_0_1px_0_rgba(255,255,255,0.15),0_2px_6px_rgba(20,30,60,0.18)] hover:brightness-105"
              >
                {t('review.showAnswer')}
                <span className="rounded-[4px] bg-on-brand/20 px-[5px] py-0.5 font-mono text-[11px]">
                  Space
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </ReviewUndo.Provider>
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
function Progress({
  cardId,
  done,
  total,
  phone,
}: {
  cardId: string
  done: number
  total: number
  /** A phone shows the counter and the bar, not the deck. */
  phone: boolean
}) {
  const t = useT()
  const format = useFormat()
  // The deck's own name, from the faces' read (shared with the card shown).
  const deck = useQuery('card.face.get', { cardId }, [], true)?.deckPath.split('::').at(-1) ?? null
  return (
    <>
      {deck && !phone && (
        <span dir="auto" className="max-w-[240px] truncate text-[13px] text-ink-3">
          {deck}
        </span>
      )}
      <div className={cn('h-1 overflow-hidden rounded bg-line-soft', phone ? 'w-20' : 'w-40')}>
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

/**
 * The card's state, and how long since it was last seen, as they were when it was shown: a
 * grade changes them before the next card comes up, and the label mustn't show that meanwhile.
 * Only once the answer shows: before, "Relearning" or "2 days ago" would hint at the answer. Its
 * line is kept meanwhile, so the card doesn't move on reveal.
 */
function Meta({
  cardId,
  showing,
  revealed,
}: {
  cardId: string
  showing: string
  revealed: boolean
}) {
  const t = useT()
  const format = useFormat()
  const live = useQueries(
    async (ask) => {
      // A card gone meanwhile (deleted elsewhere) has no state to show; other failures are failures.
      const card = await ask('card.get', { cardId }).catch((error: unknown) => {
        if (error instanceof CommandError && error.code === 'notFound') return null
        throw error
      })
      const reviews = await ask('card.history.get', { cardId })
      let last: number | null = null
      for (const review of reviews) if (last === null || review.at > last) last = review.at
      return { state: card?.state ?? null, last }
    },
    [cardId, showing],
  )
  const [shown, setShown] = useState<{ showing: string; meta: NonNullable<typeof live> }>()
  if (live && shown?.showing !== showing) setShown({ showing, meta: live })
  const meta = shown?.showing === showing ? shown.meta : undefined
  if (!meta || !revealed) return <div className="h-4" />
  return (
    <div className="font-mono text-[11.5px] text-ink-4 uppercase">
      {meta.state && t(`review.state.${meta.state}`)}
      {meta.state && meta.last !== null && ' · '}
      {meta.last !== null && t('review.lastSeen', { ago: format.ago(meta.last, Date.now()) })}
    </div>
  )
}

/** The four grades, with when each brings the card back (setting: Show next interval). */
function Grades({
  cardId,
  sessionId,
  onGrade,
  phone,
}: {
  cardId: string
  sessionId: string
  onGrade: (rating: ReviewRating) => void
  /** Across the bottom of a phone, taller, without key hints. */
  phone: boolean
}) {
  const t = useT()
  const format = useFormat()
  const show = useSettingValue('review.showIntervals')
  const intervals = useQuery('review.intervals.get', { cardId, sessionId })
  // In a preview, Good and Easy end the card (`ends`).
  const shown = (rating: ReviewRating, days: number) =>
    intervals?.ends?.includes(rating) ? t('review.ends') : format.interval(days)
  const next: Record<ReviewRating, string | null> | undefined = intervals && {
    again: shown('again', intervals.again),
    hard: shown('hard', intervals.hard),
    good: shown('good', intervals.good),
    easy: shown('easy', intervals.easy),
  }
  const ratings: ReviewRating[] = ['again', 'hard', 'good', 'easy']
  return (
    <div className={cn('grid grid-cols-4', phone ? 'gap-1.5' : 'gap-2')}>
      {ratings.map((rating, i) => (
        <button
          key={rating}
          type="button"
          onClick={() => onGrade(rating)}
          className={cn(
            'flex flex-col items-center justify-center gap-1 rounded-lg border border-line bg-surface shadow-[0_1px_2px_rgba(20,20,30,0.04)] hover:bg-pane',
            phone ? 'h-[62px]' : 'h-[60px]',
          )}
        >
          <span className={cn('flex items-center gap-2 text-sm font-medium', ratingColors[rating])}>
            {t(`review.rating.${rating}`)}
            {!phone && <Kbd>{i + 1}</Kbd>}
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
  const step = useReviewStep()
  const flag = useQuery('card.list', { cardIds: [cardId] })?.[0]?.flag ?? null
  const set = (value: FlagColor | null) =>
    bus
      .execute('card.flag', { cardIds: [cardId], flag: value }, step)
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
function MoreMenu({ cardId, ai }: { cardId: string; ai: boolean }) {
  const t = useT()
  const { bus } = useDevice()
  const [dueDate, setDueDate] = useState(false)
  const [info, setInfo] = useState(false)
  const step = useReviewStep()
  const undo = useContext(ReviewUndo)?.undo
  const card = useQuery('card.list', { cardIds: [cardId] })?.[0] ?? null
  /** The live cards of the card's note, for burying or suspending the whole note. */
  const noteCardIds = async (noteId: string) =>
    (await bus.query('card.list', { noteIds: [noteId] })).flatMap((c) => (c ? [c.id] : []))
  const fail = (error: unknown) => reportFailure(t, error)
  // A fix is written while the session goes on, and waits in Pending changes (02 §6).
  const fix = (reason: (typeof fixReasons)[number]) => {
    const note = toast.loading(t('review.fixing'))
    void bus
      .execute('ai.card.fix', { cardId, reason })
      .then((result) =>
        result.proposalId
          ? toast.success(t('review.fixProposed'), { id: note })
          : toast(t('review.fixNone'), { id: note }),
      )
      .catch((error: unknown) => {
        toast.dismiss(note)
        fail(error)
      })
  }
  const forNote = async (id: 'card.bury' | 'card.suspend') => {
    if (!card) return
    await bus.execute(id, { cardIds: await noteCardIds(card.noteId) }, step).catch(fail)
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
                  void bus.execute('card.flag', { cardIds: [cardId], flag }, step).catch(fail)
                }
              />
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={() => void bus.execute('card.bury', { cardIds: [cardId] }, step).catch(fail)}
          >
            {t('review.buryCard')}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void forNote('card.bury')}>
            {t('review.buryNote')}
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() =>
              void bus.execute('card.suspend', { cardIds: [cardId] }, step).catch(fail)
            }
          >
            {t('review.suspendCard')}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void forNote('card.suspend')}>
            {t('review.suspendNote')}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={() =>
              void bus.execute('card.forget', { cardIds: [cardId] }, step).catch(fail)
            }
          >
            {t('review.forget')}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setDueDate(true)}>
            {t('review.dueDate')}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          {ai && (
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <Sparkle className="text-brand-text" />
                {t('review.fixWithAi')}
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                {fixReasons.map((reason) => (
                  <DropdownMenuItem key={reason} onSelect={() => fix(reason)}>
                    {t(`ask.fixReason.${reason}`)}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          )}
          <DropdownMenuItem onSelect={() => setInfo(true)}>{t('editor.info')}</DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => void bus.execute('ui.cardEditor.open', { cardId }).catch(fail)}
          >
            {t('review.edit')}
            <CommandKeys id="ui.cardEditor.open" className="ms-auto" />
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => undo?.()}>{t('review.undo')}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <DueDateDialog
        cardIds={[cardId]}
        open={dueDate}
        onOpenChange={setDueDate}
        {...(step.undoScope ? { undoScope: step.undoScope } : {})}
      />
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
