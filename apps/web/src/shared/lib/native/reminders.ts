import { shell, type PhoneReminder } from './shell'

const sent = new Map<string, PhoneReminder[]>()
let changes = 0
let ending = false

const send = async (library: string, reminders: PhoneReminder[]) => {
  await shell()?.setReminders({ library, reminders })
  sent.set(library, reminders)
}

export function reminderSender(library: string): (reminders: PhoneReminder[]) => Promise<boolean> {
  const started = changes
  return async (reminders) => {
    if (ending || started !== changes) return false
    await send(library, reminders)
    return true
  }
}

export async function endReminders<T>(
  library: string,
  forGood: boolean,
  end: () => Promise<T>,
): Promise<T> {
  if (!shell()) return end()
  const before = sent.get(library) ?? []
  changes++
  ending = true
  try {
    await send(library, [])
    const result = await end()
    ending = forGood
    return result
  } catch (error) {
    ending = false
    await send(library, before).catch(console.error)
    throw error
  } finally {
    changes++
  }
}
