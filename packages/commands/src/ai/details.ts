import { fieldsByName, isStatusTag, type ReadTables } from '@keiko/core'
import { deckPath, liveDecks, noteTypeOf } from '../content/lookup.ts'
import type { CommandContext } from '../define.ts'
import { CommandError } from '../errors.ts'
import type { ContextItem } from './conversation.ts'
import { readsOf, sessionDigest } from './digests.ts'

/**
 * What a message's context points at, detailed for the model as the message is sent: the cards'
 * notes, and each review session's digest (whatever the chat, as Analyze session's has it); then
 * `more` (a digest a screen asked for). Null when there's nothing to detail.
 */
export async function contextDetails(
  ctx: CommandContext,
  context: readonly ContextItem[],
  more?: string,
): Promise<string | null> {
  const parts = [await cardDetails(ctx.store, context)]
  for (const item of context) {
    if (item.kind !== 'session') continue
    try {
      parts.push(await sessionDigest(readsOf(ctx), item.id))
    } catch (error) {
      // A session no longer there (its reviews reset) is left out; the model can say so.
      if (!(error instanceof CommandError && error.code === 'notFound')) throw error
    }
  }
  parts.push(more ?? null)
  const details = parts.filter((part): part is string => Boolean(part))
  return details.length > 0 ? details.join('\n\n') : null
}

/** How many cards a message details at most; past it, the model reads them by their ids. */
export const DETAILED_CARDS = 100

/** The most of a field the model reads in a note's details. */
const DETAIL_FIELD_CHARS = 1500

/**
 * The notes of the cards a message points at (at most `DETAILED_CARDS` cards), as the model reads
 * them with the message: each note's id, type, deck, cards and topics, then its fields by name. So
 * it works from them at once rather than reading each card (Edit with AI sends the selection so).
 * Null when nothing is pointed at, or too much.
 */
export async function cardDetails(
  store: ReadTables,
  context: readonly ContextItem[],
): Promise<string | null> {
  const ids = [...new Set(context.flatMap((item) => (item.kind === 'cards' ? item.ids : [])))]
  if (ids.length === 0 || ids.length > DETAILED_CARDS) return null
  const cards = (await store.getMany('cards', ids)).flatMap((card) =>
    card && !card.deleted ? [card] : [],
  )
  const byNote = new Map<string, typeof cards>()
  for (const card of cards) byNote.set(card.noteId, [...(byNote.get(card.noteId) ?? []), card])
  const decks = new Map((await liveDecks(store)).map((deck) => [deck.id, deck]))
  const lines: string[] = ['The notes of these cards:']
  for (const [noteId, noteCards] of byNote) {
    const note = await store.get('notes', noteId)
    const type = note ? await noteTypeOf(store, note.noteTypeId) : undefined
    if (!note || note.deleted || !type) continue
    const where = [...new Set(noteCards.map((card) => deckPath(decks, card.deckId)))].join(', ')
    const status = note.tags.filter(isStatusTag)
    lines.push(
      `- note ${noteId} (${type.name}; deck ${where}; cards ${noteCards.map((card) => card.id).join(', ')}; topics ${note.tags.filter((tag) => !isStatusTag(tag)).join(', ') || 'none'}${status.length > 0 ? `; Anki tags ${status.join(', ')}` : ''})`,
    )
    for (const [name, value] of Object.entries(fieldsByName(type, note.fields))) {
      const text =
        value.length > DETAIL_FIELD_CHARS ? `${value.slice(0, DETAIL_FIELD_CHARS)}…` : value
      lines.push(`  ${name}: ${text.replace(/\n/g, '\n    ')}`)
    }
  }
  return lines.length > 1 ? lines.join('\n') : null
}
