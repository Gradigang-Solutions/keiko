import type {
  Activity,
  Bus,
  CommandListItem,
  Progress,
  RunEffect,
  RunRecord,
} from '@keiko/commands'
import { noticeUndo } from '../notices/undoNotice'
import type { CallWorker } from './workerCalls'
import type { WorkerEvents } from './workerEvents'

export function deviceBus(call: CallWorker, events: WorkerEvents): Bus {
  let effects: Promise<Map<string, readonly RunEffect[]>> | null = null
  const effectsOf = async (id: string): Promise<readonly RunEffect[]> => {
    effects ??= (
      call(['bus', 'query'], ['command.list', { meta: true }]) as Promise<{ value: unknown }>
    )
      .then(
        ({ value }) =>
          new Map((value as CommandListItem[]).map((item) => [item.id, item.effects ?? []])),
      )
      // Not read (the worker busy restarting): asked again next time.
      .catch((error: unknown) => {
        console.error(error)
        effects = null
        return new Map<string, readonly RunEffect[]>()
      })
    return (await effects).get(id) ?? []
  }

  return {
    async execute(id: string, params?: unknown, execute: Record<string, unknown> = {}) {
      const { signal, onProgress, ...plain } = execute as {
        signal?: AbortSignal
        onProgress?: (p: Progress) => void
      }
      const long = signal || onProgress ? { signal, progress: onProgress } : undefined
      const [result, declared] = await Promise.all([
        call(['bus', 'execute'], [id, params, plain], long as never),
        effectsOf(id),
      ])
      if (declared.includes('undo') || declared.includes('redo')) {
        const { status, commandId, at } = result as {
          status: string
          commandId: string
          at?: number
        }
        noticeUndo({
          kind: declared.includes('undo') ? 'undo' : 'redo',
          status: status === 'old' || status === 'changed' ? status : 'done',
          commandId,
          ...(at === undefined ? {} : { at }),
        })
      }
      return result
    },
    async query(id: string, params?: unknown) {
      return ((await call(['bus', 'query'], [id, params])) as { value: unknown }).value
    },
    call: (...args: unknown[]) => call(['bus', 'call'], args),
    onRun: (listener: (record: RunRecord) => void) => events.onRun(listener),
    onActivity: (listener: (activity: Activity) => void) => events.onActivity(listener),
  } as unknown as Bus
}
