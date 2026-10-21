import { mediaReferences, type CardRow } from '@keiko/core'
import { defineCommand } from '../define.ts'

/**
 * Whether a media file is in use: named by a note left or a live note type (`mediaReferences`), or
 * named with a leading `_`, which Anki keeps for templates and styling to use however they like (a
 * script building a file's name), never counting it unused.
 */
const inUse = (name: string, named: ReadonlySet<string>) => name.startsWith('_') || named.has(name)

/**
 * Deletes for good what was deleted: every deleted card with its reviews and schedule changes,
 * the notes left without a live card, the deleted decks no live card or deck needs, and the media
 * no live note or note type refers to. Removed in bulk, nothing kept: stats stop counting them and
 * the space is freed (the device then lets go of the files nothing refers to). It can't be undone,
 * and empties the undo history, which could otherwise bring some of it back.
 */
export const libraryDeletedPurge = defineCommand({
  id: 'library.deleted.purge',
  effects: ['freesFiles'],
  title: 'Clear deleted items',
  writes: true,
  undo: false,
  confirm: true,
  ai: 'never',
  long: true,
  async execute(_params, ctx) {
    const cards = await ctx.store.all('cards')
    const goneCards = cards.filter((card) => card.deleted).map((card) => card.id)
    const live: CardRow[] = cards.filter((card) => !card.deleted)
    const reviews = await ctx.store.removeAll('reviews', 'cardId', goneCards)
    await ctx.store.removeAll('scheduleChanges', 'cardId', goneCards)
    await ctx.store.removeAll('cards', 'id', goneCards)

    const withCards = new Set(live.map((card) => card.noteId))
    const notes = await ctx.store.all('notes')
    const goneNotes = notes.filter((note) => note.deleted || !withCards.has(note.id))
    await ctx.store.removeAll(
      'notes',
      'id',
      goneNotes.map((note) => note.id),
    )

    // A deck stays while it's live, or holds a live card, or is the parent of one that stays.
    const decks = await ctx.store.all('decks')
    const byId = new Map(decks.map((deck) => [deck.id, deck]))
    const kept = new Set<string>()
    const keep = (id: string | null) => {
      for (let deck = id ? byId.get(id) : undefined; deck && !kept.has(deck.id);) {
        kept.add(deck.id)
        deck = deck.parentId ? byId.get(deck.parentId) : undefined
      }
    }
    for (const deck of decks) if (!deck.deleted) keep(deck.id)
    for (const card of live) keep(card.deckId)
    const goneDecks = decks.filter((deck) => !kept.has(deck.id)).map((deck) => deck.id)
    await ctx.store.removeAll('decks', 'id', goneDecks)

    // Media: what the notes left and the note types (templates, styling) refer to.
    const goneNoteIds = new Set(goneNotes.map((note) => note.id))
    const named = new Set<string>()
    for (const note of notes) {
      if (goneNoteIds.has(note.id)) continue
      for (const name of mediaReferences(null, note.fields)) named.add(name)
    }
    for (const type of await ctx.store.all('noteTypes')) {
      if (type.deleted) continue
      for (const name of mediaReferences(type, {})) named.add(name)
    }
    const media = await ctx.store.all('media')
    const goneMedia = media.filter((file) => file.deleted || !inUse(file.name, named))
    await ctx.store.removeAll(
      'media',
      'id',
      goneMedia.map((file) => file.id),
    )

    ctx.history.clear()
    return {
      cards: goneCards.length,
      reviews,
      notes: goneNotes.length,
      decks: goneDecks.length,
      media: goneMedia.length,
    }
  },
})
