import type { ImportCreated, ImportDrift, ImportTotals } from '../events/import.ts'
import { defineProjection } from './define.ts'

/** How many cards furthest off an import keeps for its drift report. */
export const DRIFT_FURTHEST = 10

const addTotals = (a: ImportTotals, b: ImportTotals): ImportTotals => ({
  notes: a.notes + b.notes,
  cards: a.cards + b.cards,
  reviews: a.reviews + b.reviews,
  media: a.media + b.media,
})

const addCreated = (a: ImportCreated, b: ImportCreated): ImportCreated => ({
  noteTypes: [...new Set([...a.noteTypes, ...b.noteTypes])],
  decks: [...new Set([...a.decks, ...b.decks])],
  presets: [...new Set([...a.presets, ...b.presets])],
  topics: [...new Set([...a.topics, ...b.topics])],
})

function addDrift(a: ImportDrift, b: ImportDrift): ImportDrift {
  const furthest = [...a.furthest, ...b.furthest]
    .toSorted((x, y) => y.days - x.days || (x.cardId < y.cardId ? -1 : 1))
    .slice(0, DRIFT_FURTHEST)
  return { compared: a.compared + b.compared, withinDay: a.withinDay + b.withinDay, furthest }
}

const none: ImportTotals = { notes: 0, cards: 0, reviews: 0, media: 0 }

/** Imports and their progress (`imports`), and media files by name (`media`). */
export const importsProjection = defineProjection({
  name: 'imports',
  version: 1,
  tables: ['imports', 'media'],
  handles: [
    'ImportStarted',
    'ImportStepDone',
    'ImportFinished',
    'ImportAborted',
    'MediaAdded',
    'MediaRemoved',
  ],
  async apply(event, tables) {
    const id = event.entity.id
    switch (event.type) {
      case 'ImportStarted': {
        const { created, ...started } = event.data
        return tables.put('imports', {
          id,
          ...started,
          status: 'running',
          startedHlc: event.meta.hlc,
          done: none,
          steps: [],
          next: { media: 0, notes: null, notesDone: false },
          renamed: {},
          created,
          drift: { compared: 0, withinDay: 0, furthest: [] },
          endedAt: null,
        })
      }
      case 'ImportStepDone': {
        const row = await tables.get('imports', id)
        const { kind, from, next } = event.data
        const step = `${kind}:${from ?? 'first'}`
        // A step already counted (repeated on another device) changes nothing.
        if (!row || row.steps.includes(step)) return
        return tables.put('imports', {
          ...row,
          steps: [...row.steps, step],
          next:
            kind === 'media'
              ? { ...row.next, media: next }
              : next === null
                ? { ...row.next, notesDone: true }
                : { ...row.next, notes: next },
          done: addTotals(row.done, event.data.done),
          created: addCreated(row.created, event.data.created),
          drift: addDrift(row.drift, event.data.drift),
          renamed: { ...row.renamed, ...event.data.renamed },
        })
      }
      case 'ImportFinished':
      case 'ImportAborted': {
        const row = await tables.get('imports', id)
        if (!row) return
        return tables.put('imports', {
          ...row,
          status: event.type === 'ImportFinished' ? 'finished' : 'aborted',
          endedAt: event.data.at,
        })
      }
      case 'MediaAdded':
        return tables.put('media', { id, deleted: false, ...event.data.media })
      case 'MediaRemoved':
        return tables.put('media', { id, deleted: true, ...event.data.media })
    }
  },
})
