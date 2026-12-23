import { formatHlc } from '@keiko/core'
import { describe, expect, test } from 'vitest'
import { seededApp } from './fixture.ts'
import { DAY, studyAll } from './study.ts'

const DEFAULTS = [
  'figures',
  'history',
  'retention',
  'forecast',
  'time',
  'answers',
  'decks',
  'topics',
]

describe('the stats page', () => {
  test('its cards are added, edited, moved, removed, undone and reset', async () => {
    const { bus, store, clock, ids } = await seededApp()
    const layout = () => bus.query('stats.layout.get')
    const order = async () => (await layout()).cards.map((card) => card.id)
    expect(await layout()).toMatchObject({ custom: false })
    expect(await order()).toEqual(DEFAULTS)

    const { statsCardId } = await bus.execute('stats.card.add', {
      kind: 'retention',
      title: 'Chemistry',
      scope: { deckId: ids.decks.chemistry },
      beforeId: 'history',
    })
    expect((await order()).slice(0, 3)).toEqual(['figures', statsCardId, 'history'])

    await bus.execute('stats.card.update', { statsCardId, width: 1, bucket: 'day', title: null })
    expect((await layout()).cards[1]).toEqual({
      id: statsCardId,
      kind: 'retention',
      width: 1,
      height: 2,
      bucket: 'day',
      scope: { deckId: ids.decks.chemistry },
    })
    await expect(bus.execute('stats.card.update', { statsCardId, days: 7 })).rejects.toMatchObject({
      code: 'failed',
    })

    await bus.execute('stats.card.update', { statsCardId: 'answers', chart: 'donut' })
    expect((await layout()).cards.find((card) => card.id === 'answers')?.chart).toBe('donut')
    await expect(
      bus.execute('stats.card.update', { statsCardId: 'decks', chart: 'donut' }),
    ).rejects.toMatchObject({ code: 'failed' })

    await bus.execute('stats.card.move', { statsCardId, beforeId: null })
    expect((await order()).at(-1)).toBe(statsCardId)
    await bus.execute('stats.card.delete', { statsCardId })
    expect(await order()).toEqual(DEFAULTS)
    await bus.execute('app.undo')
    expect((await order()).at(-1)).toBe(statsCardId)

    await bus.execute('stats.layout.arrange', { statsCardIds: ['time', 'figures', 'retention'] })
    expect((await order()).slice(0, 5)).toEqual([
      'time',
      'history',
      'figures',
      'forecast',
      'retention',
    ])
    await bus.execute('app.undo')
    expect((await order()).slice(0, -1)).toEqual(DEFAULTS)

    const deckId = (await bus.execute('deck.create', { name: 'Brief', color: 'teal' })).deckId
    const gone = { kind: 'answers', scope: { deckId } } as const
    const brief = await bus.execute('stats.card.add', gone)
    await bus.execute('deck.delete', { deckId, cards: 'delete' }, { confirmed: true })
    await bus.execute('stats.card.update', { ...brief, scope: { deckId }, chart: 'split' })
    expect((await layout()).cards.at(-1)).toMatchObject({ id: brief.statsCardId, chart: 'split' })
    await expect(bus.execute('stats.card.add', gone)).rejects.toMatchObject({ code: 'notFound' })

    const topicId = ids.topics.krebs
    const row = await store.get('topics', topicId)
    if (row)
      await store.transaction((tx) => tx.put('topics', { ...row, deleted: true }), {
        hlc: formatHlc({ ms: clock.now() + 1, counter: 0, node: 'other' }),
      })
    expect(row).toBeTruthy()
    await bus.execute('stats.card.add', { kind: 'answers', scope: { topicId } })

    await bus.execute('stats.layout.reset')
    expect(await layout()).toMatchObject({ custom: false })
    expect(await order()).toEqual(DEFAULTS)
  })

  test('a card from a newer version is left out, and kept through edits', async () => {
    const { bus, store, clock } = await seededApp()
    const newer = { id: 'newer', kind: 'orbits', width: 2, height: 2, spin: 3 }
    const known = { id: 'known', kind: 'answers', width: 2, height: 2 }
    await store.transaction(
      (tx) => tx.put('settings', { id: 'stats.layout', value: { cards: [newer, known] } }),
      { hlc: formatHlc({ ms: clock.now(), counter: 0, node: 'newer' }) },
    )

    await bus.execute('stats.card.update', { statsCardId: 'known', width: 4 })
    await bus.execute('stats.card.move', { statsCardId: 'known', beforeId: 'newer' })

    expect((await bus.query('stats.layout.get')).cards).toEqual([{ ...known, width: 4 }])
    expect((await store.get('settings', 'stats.layout'))?.value).toEqual({
      cards: [{ ...known, width: 4 }, newer],
    })
  })

  test('a layout read earlier is put back whole, keeping cards from a newer version', async () => {
    const { bus, store, clock } = await seededApp()
    const newer = { id: 'newer', kind: 'orbits', width: 2, height: 2, spin: 3 }
    const known = { id: 'known', kind: 'answers', width: 2, height: 2 }
    const value = { cards: [known, newer, { ...known, id: 'other', title: 'Mine' }] }
    await store.transaction((tx) => tx.put('settings', { id: 'stats.layout', value }), {
      hlc: formatHlc({ ms: clock.now(), counter: 0, node: 'newer' }),
    })
    const { cards } = await bus.query('stats.layout.get')

    await bus.execute('stats.card.update', { statsCardId: 'other', width: 4, title: null })
    await bus.execute('stats.card.add', { kind: 'stages' })
    await bus.execute('stats.layout.set', { cards })
    expect((await store.get('settings', 'stats.layout'))?.value).toEqual(value)

    await bus.execute('app.undo')
    expect((await bus.query('stats.layout.get')).cards).toHaveLength(3)
    const wide = cards.map((card) => ({ ...card, height: 6 }))
    await expect(bus.execute('stats.layout.set', { cards: wide })).rejects.toMatchObject({
      code: 'failed',
    })
  })

  test('hours, stages, intervals and hardest cards count the reviews and cards in scope', async () => {
    const app = await seededApp()
    const { bus, ids } = app
    await bus.execute('review.start', { scope: { kind: 'all' } })
    const day1 = await studyAll(app)
    app.clock.advance(40 * DAY)
    await bus.execute('review.start', { scope: { kind: 'all' } })
    const day2 = await studyAll(app, ['again'])

    const hours = await bus.query('stats.hours.get', { range: 'all' })
    expect(hours).toHaveLength(24)
    expect(hours.reduce((sum, hour) => sum + hour.reviews, 0)).toBe(day1 + day2)

    const total = await bus.query('card.count', { query: '' })
    const stages = await bus.query('stats.stages.get', {})
    expect(stages.total).toBe(total)
    const intervals = await bus.query('stats.intervals.get', {})
    expect(intervals.cards).toBe(stages.young + stages.mature)
    expect(intervals.groups.reduce((sum, group) => sum + group.cards, 0)).toBe(intervals.cards)

    const hardest = await bus.query('stats.hardestCards.get', {})
    expect(hardest).toHaveLength(1)
    expect(hardest[0]).toMatchObject({ lapses: 1 })
    const scopes = [{ deckId: ids.decks.biology }, { deckId: ids.decks.chemistry }]
    const scoped = await Promise.all(
      scopes.map((scope) => bus.query('stats.hardestCards.get', { scope })),
    )
    expect(scoped.flat()).toEqual(hardest)
  })
})
