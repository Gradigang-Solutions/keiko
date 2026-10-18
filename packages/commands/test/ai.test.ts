import { describe, expect, test } from 'vitest'
import { createTestApp } from '../src/testing/index.ts'

const DAY_MS = 24 * 60 * 60 * 1000

describe('ai', () => {
  test('a provider connects with a key it accepts, kept on the device, and disconnects', async () => {
    const { bus } = createTestApp()
    await expect(
      bus.execute('ai.provider.connect', { provider: 'anthropic', key: 'sk-ant-wrong' }),
    ).rejects.toMatchObject({ code: 'failed' })
    expect(await bus.query('ai.provider.list')).toEqual([])

    await bus.execute('ai.provider.connect', { provider: 'anthropic', key: ' sk-ant-good ' })
    expect(await bus.query('ai.provider.list')).toEqual([{ provider: 'anthropic', hint: 'good' }])
    expect((await bus.query('ai.model.list')).models.map((model) => model.provider)).not.toContain(
      'openai',
    )

    await bus.execute('ai.provider.disconnect', { provider: 'anthropic' }, { confirmed: true })
    expect(await bus.query('ai.provider.list')).toEqual([])
    expect((await bus.query('ai.model.list')).models).toEqual([])
  })

  test('a chosen model whose provider this device lacks falls back to a connected default', async () => {
    const { bus } = createTestApp()
    await bus.execute('settings.ai.model.set', { value: { feature: 'chat', model: 'gpt-6-astra' } })
    expect((await bus.query('ai.model.list')).used.chat).toBeNull()

    await bus.execute('ai.provider.connect', { provider: 'anthropic', key: 'sk-ant-good' })
    expect((await bus.query('ai.model.list')).used).toEqual({
      explain: 'claude-haiku-5-5',
      chat: 'claude-haiku-5-5',
      generation: 'claude-haiku-5-5',
    })

    await bus.execute('ai.provider.connect', { provider: 'openai', key: 'sk-good' })
    expect((await bus.query('ai.model.list')).used.chat).toBe('gpt-6-astra')
  })

  test('every request goes to the device’s log, kept for 12 months', async () => {
    const app = createTestApp()
    const { bus } = app
    await bus.execute('ai.provider.connect', { provider: 'openai', key: 'sk-good' })
    expect(await bus.execute('ai.provider.test', { provider: 'openai' })).toEqual({
      model: 'gpt-6-luna',
      answer: 'OK',
    })
    expect(await bus.query('ai.request.list', { days: 1 })).toMatchObject([
      {
        feature: 'test',
        provider: 'openai',
        model: 'gpt-6-luna',
        usage: { input: 12, output: 1 },
        outcome: 'done',
      },
    ])

    app.clock.advance(366 * DAY_MS)
    await bus.execute('ai.provider.test', { provider: 'openai' })
    expect(await bus.query('ai.request.list', { days: null })).toHaveLength(1)
    expect(await bus.query('ai.usage.get', { days: 30 })).toMatchObject({
      requests: 1,
      input: 12,
      output: 1,
    })
  })

  test('the log estimates what requests cost at list prices', async () => {
    const app = createTestApp()
    const { bus } = app
    await bus.execute('ai.provider.connect', { provider: 'anthropic', key: 'sk-ant-good' })
    // Claude Haiku 5.5: 12 input tokens at $0.10 a million, 1 output token at $0.50.
    await bus.execute('ai.provider.test', { provider: 'anthropic' })

    const { cost } = await bus.query('ai.usage.get', { days: 1 })

    expect(cost.input).toBeCloseTo(12 * 0.1e-6, 12)
    expect(cost.output).toBeCloseTo(0.5e-6, 12)
    expect(cost.total).toBeCloseTo(1.7e-6, 12)
    expect(cost.unpriced).toBe(0)

    // A request logged before cache writes were counted (no cacheWrite) still has a price.
    app.ai.providers.anthropic.queue([
      { type: 'message', message: { role: 'assistant', parts: [{ type: 'text', text: 'OK' }] } },
      { type: 'usage', usage: { input: 12, output: 1, cached: 0 } as never },
      { type: 'end', reason: 'done' },
    ])
    await bus.execute('ai.provider.test', { provider: 'anthropic' })
    expect((await bus.query('ai.usage.get', { days: 1 })).cost.total).toBeCloseTo(3.4e-6, 12)
  })
})
