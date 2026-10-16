import {
  derivedId,
  parseHlc,
  type CardRow,
  type CardSnapshot,
  type Row,
  type ScheduleChange,
} from '@keiko/core'
import type { CommandContext, CommandStore } from '../define.ts'

/** When the run happened, by its HLC: what a topic's `updatedAt` takes (as `derive` does). */
export const runTime = (ctx: CommandContext) => parseHlc(ctx.clock.hlc).ms

/** Tables whose rows are deleted by marking them: they stay, so sync and undo can bring them back. */
type Marked = 'cards' | 'notes' | 'noteTypes' | 'decks' | 'presets' | 'media'

/** A row deleted: it stays, marked (a card's reviews still count where it was). */
export const markDeleted = <T extends Marked>(store: CommandStore, table: T, row: Row<T>) =>
  store.put(table, { ...row, deleted: true } as Row<T>)

/**
 * A card made, with its place among the cards this run makes (`position`), and for an imported
 * one its place in its source (`order`). One made again under an id it had starts over.
 */
export async function createCard(
  ctx: CommandContext,
  id: string,
  card: CardSnapshot,
  { position, order }: { position: number; order?: CardRow['order'] },
) {
  const note = await ctx.store.get('notes', card.noteId)
  await ctx.store.put('cards', {
    id,
    deleted: false,
    ...(order ? { order } : {}),
    createdHlc: ctx.clock.hlc,
    createdPosition: position,
    tags: note?.tags ?? [],
    ...card,
  })
}

/** A change to a card's schedule (forget, due date): replayed among its reviews. */
export async function recordScheduleChange(
  ctx: CommandContext,
  cardId: string,
  { changeId, ...change }: ScheduleChange,
) {
  await ctx.store.put('scheduleChanges', {
    id: changeId,
    cardId,
    hlc: ctx.clock.hlc,
    index: ctx.clock.order(),
    ...change,
  })
}

/**
 * The id of something named that a library holds once (a deck in its parent, a topic's path, a
 * preset, a note type): derived from its name, so the same thing made on two devices is one row
 * once they sync. When that id is taken by another (renamed since), a new id.
 */
export async function namedId<T extends 'decks' | 'topics' | 'presets' | 'noteTypes'>(
  ctx: CommandContext,
  table: T,
  name: string,
  isSame: (row: Row<T>) => boolean,
): Promise<string> {
  const id = derivedId(`${table}:${name}`)
  const taken = await ctx.store.get(table, id)
  return !taken || isSame(taken) ? id : ctx.ids.next()
}
