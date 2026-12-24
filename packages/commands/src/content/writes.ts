import {
  derivedId,
  parseHlc,
  type CardRow,
  type CardSnapshot,
  type Row,
  type ScheduleChange,
} from '@keiko/core'
import type { CommandContext, CommandStore } from '../define.ts'

export const runTime = (ctx: CommandContext) => parseHlc(ctx.clock.hlc).ms

// Deleted by marking, so sync and undo can bring them back.
type Marked = 'cards' | 'notes' | 'noteTypes' | 'decks' | 'presets' | 'media'

export const markDeleted = <T extends Marked>(store: CommandStore, table: T, row: Row<T>) =>
  store.put(table, { ...row, deleted: true } as Row<T>)

// A card made again under an id it had starts over.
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

// Replayed among the card's reviews.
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

// From the name, so the same thing made on two devices syncs to one row; a new id when taken.
export async function namedId<T extends 'decks' | 'topics' | 'presets' | 'noteTypes'>(
  ctx: Pick<CommandContext, 'store' | 'ids'>,
  table: T,
  name: string,
  isSame: (row: Row<T>) => boolean,
): Promise<string> {
  const id = derivedId(`${table}:${name}`)
  const taken = await ctx.store.get(table, id)
  return !taken || isSame(taken) ? id : ctx.ids.next()
}
