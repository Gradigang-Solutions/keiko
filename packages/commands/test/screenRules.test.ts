import { describe, expect, test } from 'vitest'
import { createTestApp } from '../src/testing/index.ts'
import { seededApp } from './fixture.ts'

/** Rules a screen shows that the queries work out, so the screen copies none of them. */
describe('rules the queries give the screens', () => {
  test('preset.get gives what its decks get: its values over the Review settings', async () => {
    const { bus } = createTestApp()
    await bus.execute('settings.review.retention.set', { value: 0.85 })
    const { presetId } = await bus.execute('preset.create', {
      name: 'Exam',
      newPerDay: 5,
      learningSteps: ['5m', '30m'],
    })

    expect(await bus.query('preset.get', { presetId })).toMatchObject({
      effective: {
        newPerDay: 5,
        desiredRetention: 0.85,
        learningSteps: ['5m', '30m'],
        // Relearning falls back to the last learning step it ends up with.
        relearningSteps: ['30m'],
      },
      defaults: { desiredRetention: 0.85 },
    })
  })

  test("in a preview session, a card's intervals say Good and Easy end it", async () => {
    const app = await seededApp()
    const started = await app.bus.execute('review.start', {
      scope: { kind: 'topic', topicId: app.ids.topics.biology },
      custom: { preset: { kind: 'previewNew', days: 1 }, reschedule: false },
    })
    if ('empty' in started) throw new Error('Expected cards to preview')
    const current = await app.bus.query('review.current.get')
    const cardId = current!.cardId!

    const preview = await app.bus.query('review.intervals.get', {
      cardId,
      sessionId: started.sessionId,
    })
    expect(preview).toMatchObject({ again: 1 / 1440, hard: 10 / 1440, ends: ['good', 'easy'] })
    expect(await app.bus.query('review.intervals.get', { cardId })).not.toHaveProperty('ends')
  })
})
