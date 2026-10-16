import type { CardRow, MediaRow } from '@keiko/core'
import { defineCommand } from '../define.ts'

/** What can't be part of a media name a field refers to (`media.add`'s rule): it ends one. */
const NAME_END = /[\s/\\[\]()<>"'`]+/

/**
 * The media `text` refers to, found once for every name: the words between characters a name
 * can't hold, and what follows a `:` or `=` in them (`[sound:a.mp3]`, `src=a.png`). A name holding
 * such a character (an imported one with a space) is looked for in the text as it is, HTML- and
 * URL-encoded too. When in doubt, a file counts as used.
 */
function mediaUsedIn(text: string, media: readonly MediaRow[]): Set<string> {
  const words = new Set<string>()
  for (const word of text.split(NAME_END)) {
    if (!word) continue
    words.add(word)
    const after = word.slice(Math.max(word.lastIndexOf(':'), word.lastIndexOf('=')) + 1)
    if (after) words.add(after)
  }
  const used = new Set<string>()
  for (const { name } of media) {
    const inText = NAME_END.test(name)
      ? [name, encodeURI(name), name.replaceAll('&', '&amp;')].some((form) => text.includes(form))
      : words.has(name)
    if (inText) used.add(name)
  }
  return used
}

/**
 * Deletes for good what was deleted: every deleted card with its reviews and schedule changes,
 * the notes left without a live card, the deleted decks no live card or deck needs, and the media
 * no live note or note type refers to. Removed in bulk, nothing kept: stats stop counting them and
 * the space is freed (the device then lets go of the files nothing refers to). It can't be undone,
 * and empties the undo history, which could otherwise bring some of it back.
 */
export const libraryDeletedPurge = defineCommand({
  id: 'library.deleted.purge',
  title: 'Permanently delete deleted items',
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
    const text = [
      ...notes
        .filter((note) => !goneNoteIds.has(note.id))
        .flatMap((note) => Object.values(note.fields)),
      ...(await ctx.store.all('noteTypes'))
        .filter((type) => !type.deleted)
        .map((type) => JSON.stringify(type)),
    ].join('\n')
    const media = await ctx.store.all('media')
    const used = mediaUsedIn(text, media)
    const goneMedia = media.filter((file) => file.deleted || !used.has(file.name))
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
