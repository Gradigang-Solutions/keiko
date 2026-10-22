import type { Bus, ExecuteOptions, Progress } from '@keiko/commands'
import { sendError } from './protocol/errors'
import type { Call } from './protocol/messages'
import type { DeviceApi } from './deviceApi'
import { post } from './pageCalls'

export function runCalls(bus: Bus, api: DeviceApi) {
  const signals = new Map<number, { aborted: boolean }>()

  async function run({ id, path, args, long }: Call) {
    try {
      let value: unknown
      if (path.join('.') === 'bus.execute') {
        const [commandId, params, options = {}] = args as [string, unknown, ExecuteOptions?]
        const signal = { aborted: false }
        signals.set(id, signal)
        const execute = bus.execute as (
          id: string,
          p: unknown,
          o: ExecuteOptions,
        ) => Promise<unknown>
        value = await execute(commandId, params, {
          ...options,
          ...(long
            ? {
                signal,
                onProgress: (progress: Progress) => post({ type: 'progress', id, progress }),
              }
            : {}),
        })
      } else {
        let target: unknown = api
        for (const key of path.slice(0, -1)) target = (target as Record<string, unknown>)[key]
        const method = (target as Record<string, (...a: unknown[]) => unknown>)[path.at(-1)!]
        if (typeof method !== 'function') throw new Error(`No ${path.join('.')} on the device`)
        value = await method(...args)
      }
      post({ type: 'answer', id, value })
    } catch (error) {
      post({ type: 'answer', id, error: sendError(error) })
    } finally {
      signals.delete(id)
    }
  }

  return {
    run,
    abort: (id: number) => {
      const signal = signals.get(id)
      if (signal) signal.aborted = true
    },
  }
}
