import { shell, type PhoneReminder } from './shell'

export interface PlannedReminder extends PhoneReminder {
  day: string
}

export interface ReminderPlan {
  reminders: PlannedReminder[]
  until: number
  timeZone: string
}

const keyOf = (library: string) => `keiko.phoneReminders.${library}`

let changes = 0
let ending = false

export function sentPlan(library: string): ReminderPlan | null {
  try {
    return JSON.parse(localStorage.getItem(keyOf(library)) ?? 'null') as ReminderPlan | null
  } catch {
    return null
  }
}

function keepPlan(library: string, plan: ReminderPlan | null) {
  try {
    if (plan) localStorage.setItem(keyOf(library), JSON.stringify(plan))
    else localStorage.removeItem(keyOf(library))
  } catch (error) {
    console.error(error)
  }
}

const coming = (plan: ReminderPlan): ReminderPlan => ({
  ...plan,
  reminders: plan.reminders.filter(({ at }) => Date.parse(at) > Date.now()),
})

async function send(library: string, plan: ReminderPlan | null) {
  const reminders = (plan?.reminders ?? []).map(({ kind, at, title, body }) => ({
    kind,
    at,
    title,
    body,
  }))
  await shell()?.setReminders({ library, reminders })
  keepPlan(library, plan)
}

export function reminderSender(library: string): (plan: ReminderPlan) => Promise<void> {
  const started = changes
  return async (plan) => {
    if (ending || started !== changes) throw new Error('The library’s reminders ended meanwhile')
    await send(library, plan)
  }
}

export async function endReminders<T>(
  library: string,
  forGood: boolean,
  end: () => Promise<T>,
): Promise<T> {
  if (!shell()) return end()
  const before = sentPlan(library)
  changes++
  ending = true
  try {
    await send(library, null)
    const result = await end()
    ending = forGood
    return result
  } catch (error) {
    ending = false
    await send(library, before && coming(before)).catch(console.error)
    throw error
  } finally {
    changes++
  }
}
