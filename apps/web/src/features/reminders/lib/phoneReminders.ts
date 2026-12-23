import type { QueryId, QueryMap, SettingValue } from '@keiko/commands'
import type { MessageKey } from '@keiko/i18n'
import type { ReadSource, WebDevice } from '@/shared/lib/device'
import type { PhoneReminder } from '@/shared/lib/native/shell'
import { reminderTimes, type ReminderTime } from './reminderTimes'

export type Text = (key: MessageKey, values?: Record<string, number>) => string

export interface PhoneReminders {
  today: PhoneReminder[]
  later: PhoneReminder[]
  until: number
  timeZone: string
}

type Setting = SettingValue<'general.dailyReminder'>

const timeOf = (reminder: Setting) => (reminder.enabled ? reminder.time : null)

export const phoneTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

export async function phoneReminders(
  device: WebDevice,
  text: Text,
  read: Set<ReadSource>,
  stopped: () => boolean,
  todayKnown: (today: PhoneReminder[]) => Promise<unknown>,
): Promise<PhoneReminders | null> {
  const ask = async <K extends QueryId>(id: K, params?: QueryMap[K]['params']) => {
    const { value, tables } = await device.query(id, params)
    for (const table of tables) read.add(table)
    return value as QueryMap[K]['result']
  }
  const timeZone = phoneTimeZone()
  const { day: today, end: until, inWeek } = await ask('review.today.get')
  const plan: PhoneReminders = { today: [], later: [], until, timeZone }
  const general = await ask('settings.get', { section: 'general' })
  const account = await ask('account.get')
  if (device.library.accountId && !account?.userId) return plan

  const reviewed = (await ask('review.streak.get')).week[inWeek]
  const messageOf = async ({ kind, day }: ReminderTime) => {
    if (kind === 'streak') {
      if (reviewed && day === today) return null
      return { title: text('reminder.streak.title'), body: text('reminder.streak.body') }
    }
    const { total: count } = await ask('review.queue.get', { day })
    if (count === 0) return null
    return { title: text('reminder.daily.title'), body: text('reminder.daily.body', { count }) }
  }
  const times = reminderTimes({
    now: Date.now(),
    timeZone,
    dayStart: general['general.dayStart'] as string,
    daily: timeOf(general['general.dailyReminder'] as Setting),
    streak: timeOf(general['general.streakReminder'] as Setting),
  })
  const fill = async (list: PhoneReminder[], wanted: ReminderTime[]) => {
    for (const time of wanted) {
      if (stopped()) return false
      const message = await messageOf(time)
      if (message) list.push({ kind: time.kind, at: time.at, ...message })
    }
    return true
  }
  const isToday = ({ day }: ReminderTime) => day === today
  if (!(await fill(plan.today, times.filter(isToday)))) return null
  await todayKnown(plan.today)
  const later = times.filter((time) => !isToday(time))
  return (await fill(plan.later, later)) ? plan : null
}
