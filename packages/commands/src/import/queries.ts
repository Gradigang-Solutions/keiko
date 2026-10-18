import { z } from 'zod'
import { defineQuery } from '../define.ts'
import { CommandError } from '../errors.ts'
import { entityId } from '../content/lookup.ts'
import { ids } from './mapping.ts'

/** Notes `import.inspect` reads at a time to find those already here. */
const INSPECT_BATCH = 1000

export const importInspect = defineQuery({
  id: 'import.inspect',
  title: 'What an Anki package holds',
  schema: z.object({ blobId: entityId }),
  ai: 'never',
  // Before the user chooses: what the file holds, what's here already, what Keiko won't keep.
  async run({ blobId }, ctx) {
    const anki = ctx.services.anki
    if (!anki)
      throw new CommandError('unavailable', 'Reading Anki packages needs the import service')
    const pkg = await anki.open(blobId)
    const perDeck = await pkg.deckCardCounts()
    let alreadyHere = 0
    for (let after: number | null = null; ;) {
      const { notes } = await pkg.batch(after, INSPECT_BATCH)
      for (const note of notes) {
        const row = await ctx.store.get('notes', ids.note(note.guid))
        if (row && !row.deleted) alreadyHere++
      }
      if (notes.length < INSPECT_BATCH) break
      after = notes.at(-1)!.id
    }
    const notKept: string[] = []
    if (pkg.decks.some((deck) => deck.filtered)) {
      notKept.push('Filtered decks: their cards go back to the decks they came from')
    }
    return {
      generation: pkg.generation,
      decks: pkg.decks.map((deck) => ({
        sourceId: deck.id,
        path: deck.path,
        filtered: deck.filtered,
        cards: perDeck.get(deck.id) ?? 0,
      })),
      noteTypes: pkg.noteTypes.map((type) => ({ name: type.name, kind: type.kind })),
      totals: { ...(await pkg.counts()), media: pkg.media.length },
      mediaBytes: pkg.media.reduce((sum, file) => sum + file.size, 0),
      scheduler: pkg.settings.fsrs ? ('fsrs' as const) : ('sm2' as const),
      alreadyHere,
      notKept,
    }
  },
})

export const importGet = defineQuery({
  id: 'import.get',
  title: 'Import',
  ai: 'never',
  schema: z.object({ importId: entityId }),
  async run({ importId }, ctx) {
    const row = await ctx.store.get('imports', importId)
    if (!row) throw new CommandError('notFound', `No import ${importId}`)
    return row
  },
})

export const importList = defineQuery({
  id: 'import.list',
  title: 'Imports',
  ai: 'never',
  // Newest first; one running is offered to resume, one aborted with notes left to finish removing.
  async run(_params, ctx) {
    return (await ctx.store.all('imports')).toSorted((a, b) => b.startedAt - a.startedAt)
  },
})
