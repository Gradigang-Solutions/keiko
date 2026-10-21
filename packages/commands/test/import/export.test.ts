import { describe, expect, test } from 'vitest'
import { createNodeSqlite } from '@keiko/anki/node'
import { stripHtml } from '@keiko/core'
import { runImport } from '../../src/index.ts'
import { createTestApp, type TestApp } from '../../src/testing/index.ts'
import { seed } from '../fixture.ts'
import { DAY, endSession, grade, studyAll } from '../study.ts'
import { ankiFiles } from './helpers.ts'

/** A seeded library studied over two days (some cards forgotten), with a flag. */
async function studied() {
  const app = createTestApp({ sqlite: createNodeSqlite })
  const ids = await seed(app)
  await app.bus.execute('review.start', { scope: { kind: 'all' } })
  await studyAll(app, ['again', 'good', 'easy'])
  app.clock.advance(DAY)
  await app.bus.execute('review.start', { scope: { kind: 'all' } })
  await studyAll(app)
  await app.bus.execute('card.flag', { cardIds: [ids.cards.krebs], flag: 'blue' })
  return { ...app, ids }
}

const reviews = async (app: TestApp) =>
  (await app.bus.query('stats.summary.get', { range: 'all' })).reviews
const exported = (app: TestApp, blobId: string) => app.exports.files.get(blobId)!
const text = (app: TestApp, blobId: string) => new TextDecoder().decode(exported(app, blobId).bytes)

/**
 * What a card says and how it's scheduled, comparable across libraries: its text (Anki's
 * fields are HTML, so Markdown comes back as it renders), and its due time to the minute (Anki
 * dates each review by its own millisecond, so answers given at once are a millisecond apart).
 */
const cardsOf = async (app: TestApp) =>
  (await app.bus.query('card.search', { query: '' })).cards
    .map((card) => ({
      front: stripHtml(card.front).trim(),
      back: stripHtml(card.back).replaceAll(/\s+/g, ' ').trim(),
      deck: card.deckName,
      tags: card.tags,
      flag: card.flag,
      state: card.state,
      due: card.due === null ? null : Math.round(card.due / 60_000),
    }))
    .toSorted((a, b) => (a.front + a.back < b.front + b.back ? -1 : 1))

/** Each card's front and position, comparable across libraries. */
const positions = async (of: TestApp) =>
  (await of.bus.query('card.search', { query: '' })).cards
    .map((card) => `${stripHtml(card.front).trim()}: ${card.position}`)
    .toSorted()

describe('export', () => {
  test('export.run writes an Anki package that imports back as the same library', async () => {
    const app = await studied()
    const result = await app.bus.execute('export.run', {
      scope: { kind: 'all' },
      format: 'apkg',
      history: true,
    })
    expect(result).toMatchObject({ name: 'Keiko - Library - 2026-01-06.apkg', notes: 3, cards: 5 })

    const files = ankiFiles()
    files.put('pkg', exported(app, result.blobId).bytes)
    const copy = createTestApp({ anki: files.service, deviceId: 'copy', start: app.clock.now() })
    await runImport(copy.bus, {
      importId: '0199f000-0000-7000-8000-0000000000e1',
      blobId: 'pkg',
      name: result.name,
    })

    expect(await cardsOf(copy)).toEqual(await cardsOf(app))
    expect(await reviews(copy)).toBe(await reviews(app))
  })

  test('positions survive an Anki round trip, studied and suspended cards included', async () => {
    const app = createTestApp({ sqlite: createNodeSqlite })
    const { deckId } = await app.bus.execute('deck.create', { name: 'Words', color: 'blue' })
    const cardsOfNote = new Map<string, string[]>()
    for (const [front, noteTypeId] of [
      ['A', 'basic'],
      ['B', 'basicReverse'],
      ['C', 'basic'],
      ['D', 'basic'],
    ] as const) {
      const { cardIds } = await app.bus.execute('note.create', {
        deckId,
        noteTypeId,
        fields: { Front: front, Back: front.toLowerCase() },
        tags: [],
      })
      cardsOfNote.set(front, cardIds)
    }
    await app.bus.execute('review.start', { scope: { kind: 'all' } })
    await grade(app, 'good')
    await endSession(app)
    await app.bus.execute('card.suspend', { cardIds: cardsOfNote.get('C')! })
    await app.bus.execute('card.reposition', { cardIds: cardsOfNote.get('D')! })

    // D repositioned first, A studied, B's two cards sharing a place, C suspended.
    expect(await positions(app)).toEqual(['A: 2', 'B: 3', 'C: 4', 'D: 1', 'b: 3'])
    expect(await app.bus.query('card.count', { query: 'prop:pos<=2' })).toBe(2)
    const result = await app.bus.execute('export.run', {
      scope: { kind: 'all' },
      format: 'apkg',
      history: true,
    })
    const files = ankiFiles()
    files.put('pkg', exported(app, result.blobId).bytes)
    const copy = createTestApp({ anki: files.service, deviceId: 'copy', start: app.clock.now() })
    await runImport(copy.bus, {
      importId: '0199f000-0000-7000-8000-0000000000e2',
      blobId: 'pkg',
      name: result.name,
    })

    expect(await positions(copy)).toEqual(await positions(app))
  })

  test('export.run packs the media its notes and note types name, and only those', async () => {
    const app = createTestApp({ sqlite: createNodeSqlite })
    const ids = await seed(app)
    for (const [name, digit] of [
      ['_mincho.ttf', 'a'],
      ['data.png', 'b'],
      ['a.png', 'c'],
    ] as const) {
      app.files.upload(digit.repeat(64))
      await app.bus.execute('media.add', { name, blobId: digit.repeat(64), size: 1 })
    }
    const { noteTypeId } = await app.bus.execute('noteType.create', {
      name: 'Styled',
      from: 'basic',
    })
    await app.bus.execute('noteType.update', {
      noteTypeId,
      css: "@font-face { font-family: Mincho; src: url('_mincho.ttf'); }",
    })
    await app.bus.execute('note.create', {
      deckId: ids.decks.chemistry,
      noteTypeId,
      fields: { Front: 'Which flask? <img src="data.png">', Back: 'Erlenmeyer' },
      tags: [],
    })
    const result = await app.bus.execute('export.run', {
      scope: { kind: 'all' },
      format: 'apkg',
      history: false,
    })

    const files = ankiFiles()
    files.put('pkg', exported(app, result.blobId).bytes)
    const copy = createTestApp({ anki: files.service, deviceId: 'copy', start: app.clock.now() })
    await runImport(copy.bus, { importId: '0199f000-0000-7000-8000-0000000000e2', blobId: 'pkg' })
    // The styling's font and the field's picture; not "a.png", which "data.png" only contains.
    expect((await copy.store.all('media')).map((file) => file.name).toSorted()).toEqual([
      '_mincho.ttf',
      'data.png',
    ])
  })

  test('export.run writes a deck’s notes as CSV: note type, deck, tags, then fields', async () => {
    const app = await studied()
    const result = await app.bus.execute('export.run', {
      scope: { kind: 'deck', deckId: app.ids.decks.chemistry },
      format: 'csv',
      history: false,
    })

    const lines = text(app, result.blobId).trimEnd().split('\r\n')
    expect(lines[0]).toBe('Note type,Deck,Tags,Field 1,Field 2')
    expect(lines.slice(1)).toEqual([
      'Basic (and reversed card),Chemistry,chemistry::acids,pH of a neutral solution,7',
    ])
  })

  test('a CSV starts with a byte order mark, so spreadsheets read it as UTF-8', async () => {
    const app = await studied()
    const { deckId } = await app.bus.execute('deck.create', { name: '漢字', color: 'blue' })
    await app.bus.execute('note.create', {
      deckId,
      noteTypeId: 'basic',
      fields: { Front: '墳', Back: 'tombeau, récent' },
      tags: [],
    })
    const result = await app.bus.execute('export.run', {
      scope: { kind: 'deck', deckId },
      format: 'csv',
      history: false,
    })

    const { bytes } = exported(app, result.blobId)
    expect(bytes.slice(0, 3)).toEqual(new Uint8Array([0xef, 0xbb, 0xbf]))
    expect(text(app, result.blobId)).toContain('漢字,,墳,"tombeau, récent"')
  })

  test('stats.export writes the review log of a range and scope as CSV', async () => {
    const app = await studied()
    const all = await app.bus.execute('stats.export', { range: '1m' })
    const chemistry = await app.bus.execute('stats.export', {
      range: '1m',
      scope: { deckId: app.ids.decks.chemistry },
    })

    const rows = text(app, chemistry.blobId).trimEnd().split('\r\n')
    expect(rows[0]).toBe('Answered at,Study day,Deck,Card,Rating,Kind,Seconds')
    expect(rows).toHaveLength(chemistry.reviews + 1)
    expect(rows[1]).toBe(
      '2026-01-05T09:00:00.000Z,2026-01-05,Chemistry,pH of a neutral solution,good,new,8',
    )
    expect(chemistry.reviews).toBeLessThan(all.reviews)
  })
})
