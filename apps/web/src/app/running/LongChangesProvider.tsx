import { CommandError, type Progress, RECALCULATE_ASK } from '@keiko/commands'
import { toast } from '@keiko/ui-web/components/sonner'
import { type ReactNode, useMemo, useRef, useState } from 'react'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { useT } from '@/shared/hooks/i18n/useT'
import { whileSaving } from '@/shared/lib/screen/openWork'
import { RecalculateDialog, type Shown } from './RecalculateDialog'
import {
  type Actor,
  type LongChanges,
  LongChangesContext,
  type Reach,
} from '@/shared/hooks/useLongChanges'

type Execute = (id: string, params: unknown, options?: object) => Promise<unknown>

export function LongChangesProvider({ children }: { children: ReactNode }) {
  const t = useT()
  const { bus } = useDevice()
  const [shown, setShown] = useState<Shown | null>(null)
  const answer = useRef<((go: boolean) => void) | null>(null)
  const abort = useRef<AbortController | null>(null)
  const showing = shown?.phase === 'running'

  const calls = useMemo(() => {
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
      // A failed count runs anyway: the run itself refuses bad params.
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

    return {
      run: ((...asked: Parameters<typeof run>) => whileSaving(run(...asked))) as LongChanges['run'],
      runShown: runShown as LongChanges['runShown'],
    }
  }, [bus, t])
  const changes = useMemo<LongChanges>(() => ({ ...calls, showing }), [calls, showing])

  const cancel = () => {
    if (shown?.phase === 'ask') answer.current?.(false)
    else abort.current?.abort()
  }
  return (
    <LongChangesContext.Provider value={changes}>
      {children}
      <RecalculateDialog shown={shown} onCancel={cancel} onConfirm={() => answer.current?.(true)} />
    </LongChangesContext.Provider>
  )
}
