import { createTestApp } from '@keiko/commands/testing'
import { expect, test } from 'vitest'
import { testServer, URL } from './testServer.ts'

const { app, newUser, signIn } = testServer()

/** A session's live channel (`/sync/events`): its events, read as they come. */
async function listen(authorization: string) {
  const response = await app.fetch(
    new Request(`${URL}/sync/events`, { headers: { authorization } }),
  )
  expect(response.headers.get('content-type')).toBe('text/event-stream')
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  return {
    /** The next event's data; comments (`: ping`) are passed over. */
    async next(): Promise<{ head: number }> {
      for (;;) {
        const end = buffer.indexOf('\n\n')
        if (end >= 0) {
          const message = buffer.slice(0, end)
          buffer = buffer.slice(end + 2)
          const data = message.split('\n').find((line) => line.startsWith('data: '))
          if (data) return JSON.parse(data.slice('data: '.length)) as { head: number }
          continue
        }
        const { value, done } = await reader.read()
        if (done) throw new Error('The stream ended')
        buffer += value
      }
    },
    close: () => reader.cancel(),
  }
}

test('a push reaches the user’s other sessions as it’s stored, never the session that made it', async () => {
  const userId = await newUser()
  const mac = await signIn(userId)
  const phone = await signIn(userId)
  const macDevice = createTestApp({ server: { forUser: () => mac.sync }, deviceId: 'mac' })
  const phoneDevice = createTestApp({ server: { forUser: () => phone.sync }, deviceId: 'phone' })
  const macEvents = await listen(mac.authorization)
  const phoneEvents = await listen(phone.authorization)

  await macDevice.bus.execute('deck.create', { name: 'From the Mac', color: 'blue' })
  await macDevice.bus.execute('sync.run')
  const fromMac = await phoneEvents.next()
  await phoneDevice.bus.execute('deck.create', { name: 'From the phone', color: 'blue' })
  await phoneDevice.bus.execute('sync.run')

  // The Mac's first event is the phone's push: its own never came back to it.
  expect((await macEvents.next()).head).toBeGreaterThan(fromMac.head)
  await macEvents.close()
  await phoneEvents.close()
})
