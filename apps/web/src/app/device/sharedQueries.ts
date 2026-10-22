import type { QueryAnswer } from '@/shared/lib/device/types'
import type { CallWorker } from './workerCalls'

// The same query asked meanwhile shares the answer (Home asks for today's queue three times); a
// change clears this so a read after it never gets an answer from before it.
export function sharedQueries(call: CallWorker) {
  const asking = new Map<string, Promise<QueryAnswer>>()
  return {
    clear: () => asking.clear(),
    query(id: string, params: unknown) {
      const key = `${id}\u0000${JSON.stringify(params ?? null)}`
      let answer = asking.get(key)
      if (!answer) {
        answer = call(['bus', 'query'], [id, params]) as Promise<QueryAnswer>
        asking.set(key, answer)
        const done = () => {
          if (asking.get(key) === answer) asking.delete(key)
        }
        answer.then(done, done)
      }
      return answer
    },
  }
}
