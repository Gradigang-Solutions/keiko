import { studyDay, studyDayStart, type CardRow, type ReadTables } from '@keiko/core'

/**
 * The cards answered this study day, by their note: with bury related on, a note's other cards
 * wait for the next study day (Anki's sibling burying), as the queue has them.
 */
export async function answeredToday(
  store: ReadTables,
  now: number,
  timeZone: string,
  dayStart: string,
): Promise<Map<string, Set<string>>> {
  const from = studyDayStart(studyDay(now, timeZone, dayStart), timeZone, dayStart)
  const reviews = await store.range('reviews', 'at', { from })
  const cards = await store.getMany('cards', [...new Set(reviews.map((review) => review.cardId))])
  const byNote = new Map<string, Set<string>>()
  for (const card of cards) {
    if (!card) continue
    const ids = byNote.get(card.noteId) ?? new Set<string>()
    ids.add(card.id)
    byNote.set(card.noteId, ids)
  }
  return byNote
}

/** Whether another card of `card`'s note was answered this study day (`answeredToday`). */
export const buriedBySibling = (
  answered: ReadonlyMap<string, ReadonlySet<string>>,
  card: CardRow,
) => [...(answered.get(card.noteId) ?? [])].some((id) => id !== card.id)
