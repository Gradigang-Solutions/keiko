import type { CardRow, DeckRow, ProposalItem, ProposalRow } from '@keiko/core'
import { deckPath } from '../content/lookup.ts'
import type { QueryContext } from '../define.ts'
import type { ItemImpact } from './impact.ts'

const LISTED_NOTES = 10

/** @public Named in the declarations emitted for what returns it. */
export interface DeckSection {
  deckId: string
  itemId: string | null
  new: boolean
  name: string
  proposedName: string | null
  parent: string | null
  existingCards: number
  cards: number
  added: string[]
  corrected: string[]
}

interface NoteParams {
  deckId?: string
  noteId?: string
}

interface DeckParams {
  deckId?: string
  name?: string
  parentId?: string | null
}

const cardsMade = (item: ProposalItem) =>
  item.preview.flatMap((change) =>
    change.table === 'cards' && change.before === null && change.after
      ? [change.after as unknown as CardRow]
      : [],
  )

const decksMade = (item: ProposalItem) =>
  item.preview.flatMap((change) =>
    change.table === 'decks' && change.before === null && change.after
      ? [change.after as unknown as DeckRow]
      : [],
  )

const gone = (row: unknown) => row === null || (row as { deleted?: boolean }).deleted === true

export function cardsAdded(items: readonly ProposalItem[]): Map<string, number> {
  const made = new Map<string, { item: ProposalItem; live: boolean }>()
  for (const status of ['accepted', 'rejected'] as const)
    for (const item of items) {
      if (item.status !== status) continue
      for (const { table, id, before, after } of item.preview) {
        if (table !== 'cards') continue
        const known = made.get(id)
        if (!known && before === null && after) made.set(id, { item, live: !gone(after) })
        else if (known?.item.status === status) known.live = !gone(after)
      }
    }
  const counts = new Map<string, number>()
  for (const { item, live } of made.values())
    if (live) counts.set(item.itemId, (counts.get(item.itemId) ?? 0) + 1)
  return counts
}

export async function deckSections(
  ctx: QueryContext,
  proposal: ProposalRow,
  items: readonly ItemImpact[],
  live: readonly DeckRow[],
): Promise<DeckSection[]> {
  const notes = items.flatMap((impact, i) =>
    impact.kind === 'note' ? [{ impact, item: proposal.items[i]! }] : [],
  )
  if (notes.length <= LISTED_NOTES && !items.some((item) => item.creates === 'decks')) return []
  const decks = new Map(live.map((deck) => [deck.id, deck]))
  for (const item of proposal.items) for (const deck of decksMade(item)) decks.set(deck.id, deck)
  const landed = new Map<string, string>()
  const deckOfNote = new Map<string, string>()
  for (const { impact, item } of notes) {
    if (impact.creates !== 'notes') continue
    const { deckId, noteId } = item.params as NoteParams
    const lands = cardsMade(item)[0]?.deckId ?? deckId
    if (deckId && lands) landed.set(deckId, lands)
    if (noteId && lands) deckOfNote.set(noteId, lands)
  }

  const added = cardsAdded(proposal.items)
  const sections = new Map<string, DeckSection>()
  const add = (
    deckId: string,
    from: Pick<DeckSection, 'itemId' | 'new' | 'proposedName'>,
    name: string,
    parentId: string | null,
  ) => {
    const entry: DeckSection = {
      deckId,
      ...from,
      name,
      parent: parentId ? deckPath(decks, parentId) || null : null,
      existingCards: 0,
      cards: 0,
      added: [],
      corrected: [],
    }
    sections.set(deckId, entry)
    return entry
  }
  for (const [i, impact] of items.entries()) {
    if (impact.creates !== 'decks') continue
    const item = proposal.items[i]!
    const params = item.params as DeckParams
    const made = decksMade(item)
    const id = params.deckId ?? made.at(-1)?.id
    if (!id) continue
    const deckId = landed.get(id) ?? id
    if (sections.has(deckId)) continue
    const row =
      made.find((deck) => deck.id === id) ??
      decks.get(deckId) ??
      (await ctx.store.get('decks', deckId))
    const closed = proposal.status !== 'pending'
    const isNew = deckId === id && (closed || made.some((deck) => deck.id === id))
    const applied = proposal.status === 'applied' && item.status === 'accepted'
    if (!row && (!closed || applied)) continue
    const proposedName = params.name ?? null
    add(
      deckId,
      { itemId: item.itemId, new: isNew, proposedName },
      row?.name ?? proposedName ?? '',
      row ? row.parentId : (params.parentId ?? null),
    )
  }
  for (const { impact, item } of notes) {
    const params = item.params as NoteParams
    const cards = cardsMade(item)
    const created = impact.creates === 'notes'
    const held = created ? [] : await ctx.store.where('cards', 'noteId', params.noteId ?? '')
    const deckId = created
      ? (cards[0]?.deckId ?? params.deckId)
      : (held.find((card) => !card.deleted)?.deckId ?? deckOfNote.get(params.noteId ?? ''))
    if (!deckId) continue
    let entry = sections.get(deckId)
    if (!entry) {
      const row = decks.get(deckId) ?? (await ctx.store.get('decks', deckId))
      if (!row) continue
      entry = add(deckId, { itemId: null, new: false, proposedName: null }, row.name, row.parentId)
    }
    entry[created ? 'added' : 'corrected'].push(item.itemId)
    if (item.status === 'accepted') entry.cards += added.get(item.itemId) ?? 0
  }
  for (const entry of sections.values()) {
    if (entry.new) continue
    const cards = await ctx.store.where('cards', 'deckId', entry.deckId)
    entry.existingCards = cards.filter((card) => !card.deleted).length
  }
  return [...sections.values()]
}
