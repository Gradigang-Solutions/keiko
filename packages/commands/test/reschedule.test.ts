import type { Activity } from '../src/bus.ts'
import type { Progress } from '../src/define.ts'
import { describe, expect, test } from 'vitest'
import { seededApp } from './fixture.ts'

describe('long recalculations', () => {
  test('review.reschedule.count counts the cards of the decks whose scheduler a change makes different', async () => {
    const app = await seededApp()
    const { biology, chemistry } = app.ids.decks
    const presetId = '0199e000-0000-7000-8000-000000000002'
    await app.bus.execute('preset.create', { name: 'Exam', presetId })
    await app.bus.execute('deck.preset.set', { deckId: biology, presetId })
    const count = (commandId: string, params: unknown) =>
      app.bus.query('review.reschedule.count', { commandId, params })

    // Biology has no cards of its own; Molecular, under it, inherits its preset (3 cards).
    expect(await count('preset.update', { presetId, desiredRetention: 0.8 })).toEqual({
      cards: 3,
      decks: 1,
    })
    expect(await count('preset.update', { presetId, newPerDay: 3 })).toEqual({ cards: 0, decks: 0 })
    expect(await count('settings.review.retention.set', { value: 0.85 })).toEqual({
      cards: 5,
      decks: 2,
    })
    // Once the preset sets its own retention, the global one only reaches Chemistry.
    await app.bus.execute('preset.update', { presetId, desiredRetention: 0.8 })
    expect(await count('settings.review.retention.set', { value: 0.85 })).toEqual({
      cards: 2,
      decks: 1,
    })
    expect(await count('deck.preset.set', { deckId: chemistry, presetId })).toEqual({
      cards: 2,
      decks: 1,
    })
    // Chemistry keeps its own settings wherever it goes; a rename never recalculates.
    expect(await count('deck.move', { deckId: chemistry, parentId: biology })).toEqual({
      cards: 0,
      decks: 0,
    })
    expect(await count('deck.rename', { deckId: chemistry, name: 'Chem' })).toEqual({
      cards: 0,
      decks: 0,
    })
  })

  test('review.reschedule.count counts the deleted cards the recalculation reads too', async () => {
    const app = await seededApp()
    await app.bus.execute('card.delete', { cardIds: [app.ids.cards.krebs] }, { confirmed: true })

    // Five cards' schedules are recalculated, the deleted one's included (its history counts).
    expect(
      await app.bus.query('review.reschedule.count', {
        commandId: 'settings.review.retention.set',
        params: { value: 0.85 },
      }),
    ).toEqual({ cards: 5, decks: 2 })
  })

  test('a recalculation reports its progress, and cancelling it keeps nothing', async () => {
    const app = await seededApp()
    const { chemistry } = app.ids.decks
    for (let i = 0; i < 110; i++) {
      await app.bus.execute('note.create', {
        deckId: chemistry,
        noteTypeId: 'basic',
        fields: { Front: `Element ${i}`, Back: `${i}` },
        tags: [],
      })
    }
    const activity: Activity[] = []
    app.bus.onActivity((entry) => activity.push(entry))
    const seen: Progress[] = []
    const signal = { aborted: false }
    await expect(
      app.bus.execute(
        'settings.review.scheduler.set',
        { value: 'sm2' },
        {
          signal,
          onProgress: (progress) => {
            seen.push(progress)
            if (progress.done >= 50) signal.aborted = true
          },
        },
      ),
    ).rejects.toMatchObject({ code: 'cancelled' })
    expect(seen[0]).toEqual({ done: 0, total: 115 })
    expect((await app.bus.query('deck.get', { deckId: chemistry })).effective.scheduler).toBe(
      'fsrs',
    )
    expect(await app.bus.query('settings.get', { section: 'review' })).toMatchObject({
      'review.scheduler': 'fsrs',
    })
    expect(activity.at(-1)).toMatchObject({
      commandId: 'settings.review.scheduler.set',
      done: true,
    })
    expect(activity.some((entry) => entry.progress?.total === 115)).toBe(true)

    // Cancelled by a message, as the page's abort reaches the worker: the run lets it in.
    const later = { aborted: false }
    // Node's, typed here: the package's tests are typed without a platform.
    const { MessageChannel } = globalThis as unknown as {
      MessageChannel: new () => {
        port1: { addEventListener(type: 'message', listener: () => void): void; start(): void }
        port2: { postMessage(message: null): void; close(): void }
      }
    }
    const abort = new MessageChannel()
    abort.port1.addEventListener('message', () => {
      later.aborted = true
      abort.port2.close()
    })
    abort.port1.start()
    await expect(
      app.bus.execute(
        'settings.review.scheduler.set',
        { value: 'sm2' },
        { signal: later, onProgress: () => abort.port2.postMessage(null) },
      ),
    ).rejects.toMatchObject({ code: 'cancelled' })
    expect((await app.bus.query('deck.get', { deckId: chemistry })).effective.scheduler).toBe(
      'fsrs',
    )

    // Not cancelled, it runs to the end.
    await app.bus.execute('settings.review.scheduler.set', { value: 'sm2' })
    expect((await app.bus.query('deck.get', { deckId: chemistry })).effective.scheduler).toBe('sm2')
  })
})

describe('only what changes is recalculated', () => {
  test('a change recalculates the cards of the decks whose scheduler it changes, and no others', async () => {
    const app = await seededApp()
    const { chemistry, biology } = app.ids.decks
    for (let i = 0; i < 60; i++) {
      await app.bus.execute('note.create', {
        deckId: chemistry,
        noteTypeId: 'basic',
        fields: { Front: `Element ${i}`, Back: `${i}` },
        tags: [],
      })
    }
    // The cards a change recalculated, from the progress it reports (from 50 cards).
    const recalculated = async (id: string, params: unknown) => {
      let total = 0
      const execute = app.bus.execute as (
        id: string,
        params: unknown,
        options: object,
      ) => Promise<unknown>
      await execute(id, params, {
        onProgress: (progress: Progress) => (total = progress.total ?? 0),
      })
      return total
    }
    const presetId = '0199e000-0000-7000-8000-000000000003'
    await app.bus.execute('preset.create', { name: 'Exam', presetId })

    // A preset with the values Chemistry already has; then limits and order: nothing.
    expect(await recalculated('deck.preset.set', { deckId: chemistry, presetId })).toBe(0)
    expect(await recalculated('preset.update', { presetId, newPerDay: 5, order: 'newFirst' })).toBe(
      0,
    )
    expect(
      await recalculated('deck.settings.update', { deckId: chemistry, maxReviewsPerDay: 50 }),
    ).toBe(0)
    // Its learning steps: Chemistry's 62 cards, not Biology's.
    expect(await recalculated('preset.update', { presetId, learningSteps: ['5m'] })).toBe(62)
    // The global steps now reach Biology alone (too few cards to report); retention reaches both.
    expect(await recalculated('settings.review.learningSteps.set', { value: ['3m'] })).toBe(0)
    expect(await recalculated('settings.review.retention.set', { value: 0.85 })).toBe(65)
    expect((await app.bus.query('deck.get', { deckId: biology })).effective.learningSteps).toEqual([
      '3m',
    ])
    // Schedules are as a full recompute leaves them.
    const schedules = async () =>
      (await app.store.all('schedules')).toSorted((a, b) => (a.id < b.id ? -1 : 1))
    const before = await schedules()
    await app.store.rebuildDerived()
    expect(await schedules()).toEqual(before)
  })
})
