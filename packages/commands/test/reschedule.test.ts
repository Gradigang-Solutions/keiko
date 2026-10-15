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

    // Not cancelled, it runs to the end.
    await app.bus.execute('settings.review.scheduler.set', { value: 'sm2' })
    expect((await app.bus.query('deck.get', { deckId: chemistry })).effective.scheduler).toBe('sm2')
  })
})
