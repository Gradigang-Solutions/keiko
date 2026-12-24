import type { CardRow, DeckRow, ProposalItem, ProposalRow } from '@keiko/core'
import { deckPath } from '../content/lookup.ts'
import type { QueryContext } from '../define.ts'
import type { ItemImpact } from './impact.ts'

const LISTED_NOTES = 10

/** @public Named in the declarations emitted for what returns it. */
export interface DeckSection {
  deckId: string
  itemId: string | null
  name: string
  parent: string | null
  existingCards: number
  cards: number
  added: string[]
  corrected: string[]
}

interface ProposedDeck {
  id: string
  itemId: string
  name: string
  parentId: string | null
}

function proposedDeck(
  item: ProposalItem,
  status: ProposalRow['status'],
  live: ReadonlyMap<string, DeckRow>,
): ProposedDeck | null {
  const params = item.params as { deckId?: string; name?: string; parentId?: string | null }
  const row = item.preview.find((change) => change.table === 'decks' && change.before === null)
    ?.after as DeckRow | undefined
  const id = row?.id ?? params.deckId
  if (!id) return null
  const made = row ?? (status === 'pending' ? undefined : live.get(id))
  if (!made && status !== 'discarded') return null
  return {
    id,
    itemId: item.itemId,
    name: made?.name ?? params.name ?? '',
    parentId: made?.parentId ?? params.parentId ?? null,
  }
}

const cardsMade = (item: ProposalItem) =>
  item.preview.flatMap((change) =>
    change.table === 'cards' && change.before === null && change.after
      ? [change.after as unknown as CardRow]
      : [],
  )

export async function deckSections(
  ctx: QueryContext,
  proposal: ProposalRow,
  items: readonly ItemImpact[],
  decks: readonly DeckRow[],
): Promise<DeckSection[]> {
  const notes = items.filter((item) => item.kind === 'note').length
  if (notes <= LISTED_NOTES && !items.some((item) => item.creates === 'decks')) return []
  const live = new Map(decks.map((deck) => [deck.id, deck]))
  const made = new Map<string, ProposedDeck>()
  const sections = new Map<string, DeckSection>()
  const section = (deckId: string): DeckSection => {
    const found = sections.get(deckId)
    if (found) return found
    const proposed = made.get(deckId)
    const deck = live.get(deckId)
    const parentId = proposed ? proposed.parentId : (deck?.parentId ?? null)
    const entry: DeckSection = {
      deckId,
      itemId: proposed?.itemId ?? null,
      name: proposed?.name ?? deck?.name ?? '',
      parent: parentId ? deckPath(live, parentId) || made.get(parentId)?.name || null : null,
      existingCards: 0,
      cards: 0,
      added: [],
      corrected: [],
    }
    sections.set(deckId, entry)
    return entry
  }
  for (const [i, item] of items.entries()) {
    if (item.creates !== 'decks') continue
    const deck = proposedDeck(proposal.items[i]!, proposal.status, live)
    if (!deck) continue
    made.set(deck.id, deck)
    section(deck.id)
  }
  for (const [i, impact] of items.entries()) {
    if (impact.kind !== 'note') continue
    const item = proposal.items[i]!
    const params = item.params as { deckId?: string; noteId?: string }
    const cards = cardsMade(item)
    const created = impact.creates === 'notes'
    const deckId = created
      ? (cards[0]?.deckId ?? params.deckId)
      : (await ctx.store.where('cards', 'noteId', params.noteId ?? '')).find(
          (card) => !card.deleted,
        )?.deckId
    if (!deckId) continue
    const entry = section(deckId)
    entry[created ? 'added' : 'corrected'].push(item.itemId)
    if (item.status === 'accepted') entry.cards += cards.length
  }
  for (const entry of sections.values()) {
    if (entry.itemId !== null) continue
    const cards = await ctx.store.where('cards', 'deckId', entry.deckId)
    entry.existingCards = cards.filter((card) => !card.deleted).length
  }
  return [...sections.values()]
}
