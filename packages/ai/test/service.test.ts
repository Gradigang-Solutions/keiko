import { expect, test } from 'vitest'
import { createAi, createFakeProvider, memoryAiStorage } from '../src/index.ts'

test('a request stopped mid-answer ends as stopped and is logged so', async () => {
  const ai = createAi({
    storage: memoryAiStorage(),
    providers: { anthropic: createFakeProvider('anthropic') },
  })
  await ai.connect('anthropic', 'good-key')
  const controller = new AbortController()
  const events = []
  for await (const event of ai.stream(
    'chat',
    { model: 'claude-haiku-5-5', instructions: '', messages: [] },
    { context: 'Chat', signal: controller.signal },
  )) {
    events.push(event)
    // The user presses Stop once the first words show.
    if (event.type === 'text') controller.abort()
  }

  expect(events.at(-1)).toEqual({ type: 'end', reason: 'stopped' })
  expect(await ai.requests(0)).toMatchObject([{ outcome: 'stopped', context: 'Chat' }])
})
