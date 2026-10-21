import { type CommandId, type CommandMap, CommandError, type Progress } from '@keiko/commands'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@keiko/ui-web/components/alert-dialog'
import { Button } from '@keiko/ui-web/components/button'
import { Kbd } from '@keiko/ui-web/components/kbd'
import { Progress as ProgressBar } from '@keiko/ui-web/components/progress'
import { toast } from '@keiko/ui-web/components/sonner'
import { createContext, type ReactNode, useContext, useRef, useState } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'

/**
 * From how many cards a change that recalculates schedules asks first, and shows its progress
 * (storage.md §5, decision 8). Below it, a change runs at once; the activity cue covers it.
 */
export const RECALCULATE_ASK = 500

/** What a change recalculates (`review.reschedule.count`). */
export interface Reach {
  cards: number
  decks: number
}

type Actor = 'user' | 'palette'

/** What runs commands that may recalculate many schedules. */
export interface LongChanges {
  /**
   * Runs a command. One reaching `RECALCULATE_ASK` cards or more asks first, then shows its
   * progress with Cancel. True when it ran; false when the user cancelled, before or during
   * (then nothing changed). Other failures are thrown, as `bus.execute` throws them.
   */
  run<K extends CommandId>(
    id: K,
    params: CommandMap[K]['params'],
    /** `confirmed`: the user already confirmed a `confirm` command (its own dialog). */
    options?: { actor?: Actor; confirmed?: boolean },
  ): Promise<boolean>
  /** Runs it with its progress shown, the user having agreed already (a form's Save). */
  runShown<K extends CommandId>(
    id: K,
    params: CommandMap[K]['params'],
    reach: Reach,
  ): Promise<boolean>
  /** Whether a change's progress shows now (the activity cue stays out of its way). */
  showing: boolean
}

const LongChangesContext = createContext<LongChanges | null>(null)

export function useLongChanges(): LongChanges {
  const changes = useContext(LongChangesContext)
  if (!changes) throw new Error('useLongChanges outside LongChangesProvider')
  return changes
}

interface Shown {
  reach: Reach
  phase: 'ask' | 'running'
  progress: Progress | null
}

type Execute = (id: string, params: unknown, options?: object) => Promise<unknown>

/**
 * Runs changes that recalculate schedules (storage.md §5): the dialog that says how many cards
 * one reaches before it runs (Recalculate, Cancel), then its progress with Cancel, which rolls it
 * back whole; a toast when it's done.
 */
export function LongChangesProvider({ children }: { children: ReactNode }) {
  const t = useT()
  const format = useFormat()
  const { bus } = useDevice()
  const [shown, setShown] = useState<Shown | null>(null)
  /** The answer the dialog waits for while it asks, and the running change's abort. */
  const answer = useRef<((go: boolean) => void) | null>(null)
  const abort = useRef<AbortController | null>(null)
  const execute = bus.execute as Execute

  async function runShown(
    id: string,
    params: unknown,
    reach: Reach,
    actor: Actor = 'user',
    confirmed = false,
  ) {
    const controller = new AbortController()
    abort.current = controller
    setShown({ reach, phase: 'running', progress: null })
    try {
      await execute(id, params, {
        actor,
        ...(confirmed ? { confirmed } : {}),
        signal: controller.signal,
        onProgress: (progress: Progress) =>
          setShown((now) => (now?.phase === 'running' ? { ...now, progress } : now)),
      })
      toast.success(t('recalculate.done', { cards: reach.cards }))
      return true
    } catch (error) {
      if (error instanceof CommandError && error.code === 'cancelled') {
        toast(t('recalculate.cancelled'))
        return false
      }
      throw error
    } finally {
      abort.current = null
      setShown(null)
    }
  }

  async function run(
    id: string,
    params: unknown,
    options: { actor?: Actor; confirmed?: boolean } = {},
  ) {
    const actor = options.actor ?? 'user'
    const confirmed = options.confirmed === true
    // Params the command refuses are refused by the run itself, as they would be without this.
    const reach = await bus
      .query('review.reschedule.count', { commandId: id, params })
      .catch(() => ({ cards: 0, decks: 0 }))
    if (reach.cards < RECALCULATE_ASK) {
      await execute(id, params, { actor, ...(confirmed ? { confirmed } : {}) })
      return true
    }
    const go = await new Promise<boolean>((resolve) => {
      answer.current = resolve
      setShown({ reach, phase: 'ask', progress: null })
    })
    answer.current = null
    if (!go) {
      setShown(null)
      return false
    }
    return runShown(id, params, reach, actor, confirmed)
  }

  const cancel = () => {
    if (shown?.phase === 'ask') answer.current?.(false)
    else abort.current?.abort()
  }
  const changes: LongChanges = {
    run: run as LongChanges['run'],
    runShown: runShown as LongChanges['runShown'],
    showing: shown?.phase === 'running',
  }
  const total = shown?.progress?.total
  const done = shown?.progress?.done ?? 0
  return (
    <LongChangesContext.Provider value={changes}>
      {children}
      <AlertDialog open={shown !== null} onOpenChange={(open) => !open && cancel()}>
        <AlertDialogContent
          onOpenAutoFocus={(event) => {
            // Asked, ↵ recalculates; running, it cancels (the only button).
            event.preventDefault()
            ;(event.currentTarget as HTMLElement)
              .querySelector<HTMLButtonElement>('[data-default]')
              ?.focus()
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t(shown?.phase === 'running' ? 'recalculate.running' : 'recalculate.title')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {shown?.phase === 'running'
                ? t('recalculate.waiting')
                : t('recalculate.body', {
                    cards: shown?.reach.cards ?? 0,
                    decks: shown?.reach.decks ?? 0,
                  })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {shown?.phase === 'running' && (
            <div className="flex flex-col gap-1.5">
              <ProgressBar
                // No easing: the work holds the page's thread, and an eased bar lags far behind.
                className="[&>[data-slot=progress-indicator]]:transition-none"
                value={total ? (done / total) * 100 : 0}
                aria-label={t('recalculate.running')}
              />
              <span className="text-[12.5px] text-ink-4">
                {total
                  ? t('recalculate.progress', { done: format.number(done), total })
                  : t('recalculate.starting')}
              </span>
            </div>
          )}
          <AlertDialogFooter>
            <Button
              variant="outline"
              data-default={shown?.phase === 'running' ? '' : undefined}
              onClick={cancel}
            >
              {t('dialog.cancel')}
              <Kbd>Esc</Kbd>
            </Button>
            {shown?.phase === 'ask' && (
              <Button data-default="" onClick={() => answer.current?.(true)}>
                {t('recalculate.confirm')}
                <Kbd className="border-on-brand/30 bg-on-brand/15 text-on-brand">↵</Kbd>
              </Button>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </LongChangesContext.Provider>
  )
}
