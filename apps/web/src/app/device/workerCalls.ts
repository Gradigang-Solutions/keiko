import type { Progress } from '@keiko/commands'
import { receiveError } from '../worker/protocol/errors'
import type { Answer, ToWorker } from '../worker/protocol/messages'

export type CallWorker = (
  path: string[],
  args: unknown[],
  long?: { progress?: (p: Progress) => void; signal?: AbortSignal },
) => Promise<unknown>

export function workerCalls(send: (message: ToWorker) => void) {
  let calls = 0
  const pending = new Map<
    number,
    { resolve: (v: unknown) => void; reject: (e: Error) => void; progress?: (p: Progress) => void }
  >()

  const call: CallWorker = (path, args, long) => {
    const id = ++calls
    send({ type: 'call', id, path, args, ...(long ? { long: true } : {}) })
    long?.signal?.addEventListener('abort', () => send({ type: 'abort', id }), { once: true })
    return new Promise((resolve, reject) =>
      pending.set(id, { resolve, reject, ...(long?.progress ? { progress: long.progress } : {}) }),
    )
  }

  return {
    call,
    answered(message: Answer) {
      const waiting = pending.get(message.id)
      pending.delete(message.id)
      if (message.error) waiting?.reject(receiveError(message.error))
      else waiting?.resolve(message.value)
    },
    progress(id: number, progress: Progress) {
      pending.get(id)?.progress?.(progress)
    },
  }
}
