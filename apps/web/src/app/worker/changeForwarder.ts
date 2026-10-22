import { commands, type Bus } from '@keiko/commands'
import type { TableName } from '@keiko/core'
import { post } from './pageCalls'

type Change = { tables: ReadonlySet<TableName>; reset?: boolean }

const forward = (change: Change) =>
  post({ type: 'changed', tables: [...change.tables], reset: change.reset === true })

const BUSY_CHANGES_MS = 2000
// A chat's answer is long, but changes made meanwhile (a proposal) show at once.
const longCommands = new Set(
  commands.filter((command) => command.long && !command.liveChanges).map((command) => command.id),
)

// During a long run (and just after) changes are batched every two seconds: reading again after
// each step would take the worker from the run. Otherwise they go at once, as a review needs.
export function changeForwarder(bus: Bus) {
  const running = new Set<number>()
  let endedAt = 0
  let sentAt = 0
  let gathered: { tables: Set<TableName>; reset: boolean } | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  const send = () => {
    timer = null
    if (!gathered) return
    forward(gathered)
    gathered = null
    sentAt = Date.now()
  }
  bus.onActivity((activity) => {
    if (!longCommands.has(activity.commandId)) return
    if (activity.done) {
      running.delete(activity.key)
      endedAt = Date.now()
    } else running.add(activity.key)
  })
  return (change: Change) => {
    const busy = running.size > 0 || Date.now() - endedAt < BUSY_CHANGES_MS
    if (!busy && !gathered) {
      forward(change)
      return
    }
    gathered ??= { tables: new Set(), reset: false }
    for (const table of change.tables) gathered.tables.add(table)
    gathered.reset ||= change.reset === true
    timer ??= setTimeout(send, Math.max(0, BUSY_CHANGES_MS - (Date.now() - sentAt)))
  }
}
