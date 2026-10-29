import type { McpLibraries } from '@keiko/mcp'
import { messagesOf, type MessageKey } from '@keiko/i18n'
import type { InterfaceLanguage } from '@keiko/core'
import { IntlMessageFormat } from 'intl-messageformat'
import type { Pool } from 'pg'
import { remindersDue, type ReminderKind, type ReminderTimes } from './due.ts'
import type { PushSender, ReminderPush } from './push.ts'

interface ReminderRow extends ReminderTimes {
  user_id: string
  device_id: string
  endpoint: string
  p256dh: string
  auth: string
  language: InterfaceLanguage
  session_id: string | null
}

export interface RemindersOptions {
  pool: Pool
  libraries: McpLibraries
  push: PushSender | null
  /** False once the device's session was signed out or expired. */
  liveSession(sessionId: string): Promise<boolean>
}

export function createReminders({ pool, libraries, push, liveSession }: RemindersOptions) {
  const drop = (row: ReminderRow) =>
    pool.query('DELETE FROM keiko_reminders WHERE user_id = $1 AND device_id = $2', [
      row.user_id,
      row.device_id,
    ])

  async function remind(
    sender: PushSender,
    row: ReminderRow,
    due: { kind: ReminderKind; on: string }[],
  ) {
    const pushes = await libraries.use(row.user_id, async (library) => {
      await library.sync()
      const { bus } = library.device
      const options = { timeZone: row.time_zone }
      const text = (key: MessageKey, values?: Record<string, number>) =>
        String(new IntlMessageFormat(messagesOf(row.language)[key], row.language).format(values))
      const found = new Map<ReminderKind, ReminderPush>()
      for (const { kind } of due) {
        if (kind === 'daily') {
          const { total } = await bus.query('review.queue.get', {}, options)
          if (total === 0) continue
          found.set(kind, {
            kind,
            userId: row.user_id,
            title: text('reminder.daily.title'),
            body: text('reminder.daily.body', { count: total }),
          })
        } else {
          const today = await bus.query('review.today.get', undefined, options)
          const { week } = await bus.query('review.streak.get', undefined, options)
          if (week[today.inWeek]) continue
          found.set(kind, {
            kind,
            userId: row.user_id,
            title: text('reminder.streak.title'),
            body: text('reminder.streak.body'),
          })
        }
      }
      return found
    })
    const subscription = { endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } }
    // Each marked as soon as it's done, so a later failure never sends it again. Marked whether
    // sent or not: a reminder with nothing to say isn't looked at again that day.
    for (const { kind, on } of due) {
      const reminder = pushes.get(kind)
      if (reminder && (await sender.send(subscription, reminder)) === 'gone') return drop(row)
      await pool.query(
        `UPDATE keiko_reminders SET ${kind}_sent_on = $3 WHERE user_id = $1 AND device_id = $2`,
        [row.user_id, row.device_id, on],
      )
    }
  }

  return {
    async tick(now: number): Promise<void> {
      if (!push) return
      const { rows } = await pool.query<ReminderRow>(
        `SELECT r.*, d.session_id FROM keiko_reminders r
         LEFT JOIN keiko_devices d USING (user_id, device_id)`,
      )
      for (const row of rows) {
        const due = remindersDue(row, now)
        if (due.length === 0) continue
        try {
          if (!row.session_id || !(await liveSession(row.session_id))) await drop(row)
          else await remind(push, row, due)
        } catch (error) {
          console.error(`Reminder for ${row.user_id} failed`, error)
        }
      }
    },
  }
}
