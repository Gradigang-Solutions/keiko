import { createHlcClock, createSequentialIds } from '@keiko/core'
import { describe, expect, test } from 'vitest'
import { createBus, type RunRecord } from '../src/bus.ts'
import { defineCommand } from '../src/define.ts'
import { agentTools } from '../src/ai/tools.ts'
import { createTestApp, createTestStore } from '../src/testing/index.ts'
import { seededApp } from './fixture.ts'

describe('command metadata', () => {
  test("a run's record carries its command's effects and those of the commands it ran", async () => {
    const inner = defineCommand({
      id: 'test.inner',
      title: 'Inner',
      writes: true,
      ai: 'never',
      effects: ['freesFiles'],
      async execute() {},
    })
    const outer = defineCommand({
      id: 'test.outer',
      title: 'Outer',
      writes: true,
      ai: 'never',
      effects: ['syncAfter'],
      async execute(_params, ctx) {
        await ctx.execute('test.inner' as never, undefined as never)
      },
    })
    const bus = createBus({
      store: createTestStore(),
      deviceId: 'device-1',
      clock: createHlcClock({ node: 'device-1', now: () => 1_000 }),
      ids: createSequentialIds('id'),
      runIds: createSequentialIds('run'),
      commands: [inner, outer],
      queries: [],
    })
    const records: RunRecord[] = []
    bus.onRun((record) => records.push(record))

    await bus.execute('test.outer' as never, undefined as never)

    expect(records).toHaveLength(1)
    expect(records[0]!.effects.toSorted()).toEqual(['freesFiles', 'syncAfter'])
  })

  test('command.list with meta says how the palette offers each command', async () => {
    const { bus } = createTestApp()
    const list = await bus.query('command.list', { meta: true })
    const byId = new Map(list.map((item) => [item.id, item]))

    expect(byId.get('settings.review.retention.set')).toMatchObject({
      setting: { key: 'review.retention', section: 'review', unit: 'percent' },
      palette: { group: 'settings', listed: true },
    })
    // Acting on one deck: picked first.
    expect(byId.get('nav.deck.open')?.palette).toEqual({
      group: 'navigate',
      listed: false,
      picks: 'deck',
    })
    // A screen's own step isn't listed; a dialog that opens anywhere is.
    expect(byId.get('ui.palette.close')?.palette?.listed).toBe(false)
    expect(byId.get('ui.newDeck.open')?.palette).toMatchObject({ group: 'create', listed: true })
    expect(byId.get('settings.sync.live.set')?.effects).toEqual(['liveSync'])
    // Without `meta`, the list stays as the AI and MCP read it.
    expect((await bus.query('command.list', {}))[0]).not.toHaveProperty('palette')
  })

  test("an answer's tool results say what they are: a read, the material read, a proposal", async () => {
    const { bus, ids } = await seededApp()
    const { materialId } = await bus.execute('topic.material.add', {
      topicId: ids.topics.krebs,
      kind: 'note',
      title: 'Yield',
      markdown: '# Yield',
    })
    const tools = agentTools(bus, { chatId: 'chat-1' })

    const decks = await tools.run({ id: 'call-1', name: 'deck_list', input: {} })
    expect(decks.info).toMatchObject({ kind: 'read', count: expect.any(Number) })
    const material = await tools.run({
      id: 'call-2',
      name: 'topic_material_get',
      input: { materialId },
    })
    expect(material.info).toEqual({ kind: 'read', material: { id: materialId, title: 'Yield' } })
    const proposed = await tools.run({
      id: 'call-3',
      name: 'deck_create',
      input: { name: 'Physics', color: 'blue' },
    })
    expect(proposed.info).toMatchObject({ kind: 'proposed', proposalId: tools.proposalId() })
  })
})
