import { describe, expect, test } from 'vitest'
import * as fc from 'fast-check'
import { agentTools } from '../src/index.ts'
import { seededApp } from './fixture.ts'

/** A query asked by id, its params and result untyped: the paging contract is the same for all. */
type AnyQuery = (id: string, params?: unknown) => Promise<unknown>

interface PageRead {
  total: number
  nextCursor: string | null
  [list: string]: unknown
}

/** A library with enough decks, topics and proposals for each list to take several pages. */
async function pagedApp() {
  const app = await seededApp()
  for (const name of ['Physics', 'History', 'Art', 'Music', 'Zoology']) {
    const { deckId } = await app.bus.execute('deck.create', { name, color: 'blue' })
    await app.bus.execute('deck.create', {
      name: `${name} basics`,
      color: 'blue',
      parentId: deckId,
    })
    await app.bus.execute('note.create', {
      deckId,
      noteTypeId: 'basic',
      fields: { Front: `${name}?`, Back: name },
      tags: [`${name.toLowerCase()}::intro`, 'shared'],
    })
  }
  for (const name of ['One', 'Two', 'Three', 'Four'])
    await app.bus.call('ai', 'deck.create', { name, color: 'blue' })
  return app
}

/** The paged lists, each with params and the name of its rows in a page. */
const lists: [string, Record<string, unknown>, string][] = [
  ['deck.list', {}, 'decks'],
  ['topic.tree.get', {}, 'topics'],
  ['topic.list', { sort: 'name' }, 'topics'],
  ['topic.list', { sort: 'mastery', descending: true }, 'topics'],
  ['topic.list', { sort: 'cards', filter: 'without' }, 'topics'],
  ['stats.byDeck.get', { range: 'all', sort: 'retention', descending: true }, 'decks'],
  ['stats.byTopic.get', { range: 'all', sort: 'weakest' }, 'topics'],
  ['proposal.list', {}, 'proposals'],
  ['topic.unused.list', {}, 'topics'],
]

describe('paging', () => {
  test('pages read in turn give the whole list, in its order, and a cursor keeps its place as rows are added', async () => {
    const app = await pagedApp()
    const query = app.bus.query as AnyQuery
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(...lists),
        fc.integer({ min: 1, max: 4 }),
        async ([id, params, key], limit) => {
          const whole = (await query(id, params)) as unknown[]
          const read: unknown[] = []
          let page = (await query(id, { ...params, limit })) as PageRead
          for (;;) {
            expect(page.total).toBe(whole.length)
            expect((page[key] as unknown[]).length).toBeLessThanOrEqual(limit)
            read.push(...(page[key] as unknown[]))
            if (page.nextCursor === null) break
            page = (await query(id, { ...params, limit, cursor: page.nextCursor })) as PageRead
          }
          expect(read).toEqual(whole)
        },
      ),
      { numRuns: 40 },
    )

    // A topic added before the cursor's place doesn't shift the next page.
    const first = (await query('topic.list', { sort: 'name', limit: 3 })) as PageRead
    const before = (await query('topic.list', { sort: 'name' })) as { path: string }[]
    await app.bus.execute('note.create', {
      deckId: app.ids.decks.chemistry,
      noteTypeId: 'basic',
      fields: { Front: 'First', Back: 'topic' },
      tags: ['aaa'],
    })
    const next = (await query('topic.list', {
      sort: 'name',
      cursor: first.nextCursor,
    })) as PageRead & { topics: { path: string }[] }
    expect(next.total).toBe(before.length + 1)
    expect(next.topics.map((topic) => topic.path)).toEqual(
      before.slice(3, 3 + next.topics.length).map((topic) => topic.path),
    )
    // A cursor goes back to the call that gave it.
    await expect(query('topic.list', { sort: 'cards', cursor: first.nextCursor })).rejects.toThrow(
      'Invalid cursor',
    )
  })

  test('a list too long for the AI says how to page it, and its pages read on from there', async () => {
    const app = await seededApp()
    for (let i = 0; i < 300; i++)
      await app.bus.execute('deck.create', { name: `Deck number ${i}`, color: 'blue' })
    const tools = agentTools(app.bus)
    const run = async (input: unknown) =>
      JSON.parse((await tools.run({ id: 'call', name: 'deck_list', input })).content)

    const whole = await run({})
    expect(whole.cut).toContain('a page at a time: pass limit')
    expect(whole.cut).toContain('nextCursor')
    expect(whole.cut).toContain('rootId reads one subtree alone')
    const page = await run({ limit: 50 })
    expect(page.cut).toBeUndefined()
    expect(page).toMatchObject({ total: 302, nextCursor: expect.any(String) })
    const next = await run({ limit: 50, cursor: page.nextCursor })
    const paths = [...page.decks, ...next.decks].map((deck: { path: string }) => deck.path)
    expect(new Set(paths).size).toBe(paths.length)
    expect(paths.slice(0, 3)).toEqual(['Biology', 'Biology::Molecular', 'Chemistry'])
  })
})
