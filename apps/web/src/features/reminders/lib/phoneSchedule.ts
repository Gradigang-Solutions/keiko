import type { DeviceChange, ReadSource, WebDevice } from '@/shared/lib/device'
import { reminderSender } from '@/shared/lib/native/reminders'
import { phoneReminders, phoneTimeZone, type PhoneReminders, type Text } from './phoneReminders'

const SETTLE_MS = 2_000

export function phoneSchedule(device: WebDevice) {
  const library = device.library.id
  const read = new Set<ReadSource>()
  let text: Text | null = null
  let plan: PhoneReminders | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let owed = false
  let running = false
  let reviewing = false
  let withdrawn = false

  const waits = () => plan !== null && reviewing && document.visibilityState === 'visible'

  function want() {
    owed = true
    clearTimeout(timer)
    timer = setTimeout(() => void run(), SETTLE_MS)
  }

  async function run() {
    clearTimeout(timer)
    if (running || !owed || !text || waits()) return
    running = true
    owed = false
    try {
      const send = reminderSender(library)
      const made = await phoneReminders(device, text, read, waits, async (today) => {
        if (!withdrawn || !plan || waits()) return
        withdrawn = false
        await send([...today, ...plan.later])
      })
      if (made && !waits() && (await send([...made.today, ...made.later]))) {
        plan = made
        withdrawn = false
      } else want()
    } catch (error) {
      console.error(error)
    } finally {
      running = false
      if (owed && waits()) forgetToday()
      else if (owed) want()
    }
  }

  function forgetToday() {
    owed = true
    if (!plan || withdrawn) return
    withdrawn = true
    void reminderSender(library)(plan.later).catch(console.error)
  }

  return {
    say(words: Text) {
      text = words
      want()
    },
    changed({ reset, tables }: DeviceChange) {
      if (!reset && ![...tables].some((table) => read.has(table))) return
      if (waits()) forgetToday()
      else want()
    },
    review(now: boolean) {
      reviewing = now
      if (!now && owed) want()
    },
    looked() {
      if (document.visibilityState === 'hidden') void run()
      else if (plan && (Date.now() >= plan.until || phoneTimeZone() !== plan.timeZone)) want()
    },
    stop: () => clearTimeout(timer),
  }
}
