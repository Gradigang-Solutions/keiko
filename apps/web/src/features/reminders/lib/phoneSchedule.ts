import type { DeviceChange, ReadSource, WebDevice } from '@/shared/lib/device'
import { reminderSender, sentPlan } from '@/shared/lib/native/reminders'
import { shell } from '@/shared/lib/native/shell'
import { phoneReminders, phoneTimeZone, type Text } from './phoneReminders'
import { comingDaysOf } from './reminderTimes'

const SETTLE_MS = 2_000
const RETRY_MS = [5_000, 30_000, 120_000]

export function phoneSchedule(device: WebDevice) {
  const library = device.library.id
  const read = new Set<ReadSource>()
  let text: Text | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let countOwed = false
  let withdrawalOwed = false
  let withdrawn = false
  let running = false
  let reviewing = false
  let failures = 0

  const waits = () => reviewing && document.visibilityState === 'visible'
  const due = () => withdrawalOwed || (countOwed && !waits())

  function workIn(ms: number) {
    clearTimeout(timer)
    timer = setTimeout(() => void work(), ms)
  }

  function want() {
    countOwed = true
    failures = 0
    workIn(SETTLE_MS)
  }

  async function work() {
    clearTimeout(timer)
    if (running || !due()) return
    running = true
    let next: number | undefined = SETTLE_MS
    try {
      if (withdrawalOwed) await withdrawToday()
      if (countOwed && !waits()) await count()
      failures = 0
    } catch (error) {
      console.error(error)
      next = RETRY_MS[failures++]
    }
    running = false
    if (due() && next !== undefined) workIn(next)
  }

  async function withdrawToday() {
    const send = reminderSender(library)
    await shell()?.hideReminders({ library })
    const { value } = await device.query('review.today.get', undefined)
    const plan = sentPlan(library)
    if (plan) await send(comingDaysOf(plan, (value as { day: string }).day))
    withdrawalOwed = false
    withdrawn = true
  }

  async function count() {
    if (!text) return
    countOwed = false
    try {
      const send = reminderSender(library)
      const plan = await phoneReminders(device, text, read, waits, async (today, day) => {
        const sent = sentPlan(library)
        if (!withdrawn || !sent || waits()) return
        withdrawn = false
        const coming = comingDaysOf(sent, day)
        await send({ ...coming, reminders: [...today, ...coming.reminders] })
      })
      if (!plan || waits()) {
        countOwed = true
        return
      }
      withdrawn = false
      await send(plan)
    } catch (error) {
      countOwed = true
      throw error
    }
  }

  function graded() {
    countOwed = true
    if (withdrawn) return
    withdrawalOwed = true
    failures = 0
    void work()
  }

  return {
    say(words: Text) {
      text = words
      want()
    },
    changed({ reset, tables }: DeviceChange) {
      if (reviewing && tables.has('reviews')) graded()
      else if (reset || [...tables].some((table) => read.has(table))) want()
    },
    review(now: boolean) {
      reviewing = now
      if (!now && countOwed) want()
    },
    looked() {
      if (document.visibilityState === 'hidden') {
        failures = 0
        void work()
        return
      }
      const plan = sentPlan(library)
      if (plan && (Date.now() >= plan.until || phoneTimeZone() !== plan.timeZone)) want()
      else if (countOwed) want()
    },
    stop: () => clearTimeout(timer),
  }
}
