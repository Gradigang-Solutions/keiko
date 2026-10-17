import { createTestApp } from '@keiko/commands/testing'
import { hex, sha256, utf8 } from '@keiko/core'
import { expect, test } from 'vitest'
import { collectFiles, FILE_GRACE_MS } from '../src/files/collect.ts'
import { pool } from './syncBackend.ts'
import { testServer } from './testServer.ts'

// Needs the local stack's Garage as well as Postgres (`docker compose up`).
const server = testServer({ files: true })
const { newUser, signIn } = server

const message = (id: string, files: string[] = []) => ({
  id,
  at: Date.now(),
  files,
  body: { role: 'user', parts: [{ type: 'text', text: id }] },
})

test('chats keep each message once, outside the library: an Upload leaves them', async () => {
  const userId = await newUser()
  const session = await signIn(userId)
  await session.chats.save('chat-1', { at: Date.now(), title: 'Por vs. para' })
  await session.chats.append('chat-1', [message('m1'), message('m2')])
  // A retried request adds nothing.
  const again = await session.chats.append('chat-1', [message('m2')])
  expect(again).toMatchObject({ id: 'chat-1', messages: 2, deleted: false })

  // The library is replaced from a device: chats aren't library data.
  const device = createTestApp({ server: { forUser: () => session.sync }, deviceId: 'mac' })
  await device.bus.execute('deck.create', { name: 'Mine', color: 'blue' })
  await device.bus.execute(
    'sync.remote.overwrite',
    { confirmation: 'overwrite' },
    { confirmed: true },
  )

  expect((await session.chats.list(0)).chats).toMatchObject([
    { id: 'chat-1', title: 'Por vs. para', messages: 2 },
  ])
  const { messages } = await session.chats.messages('chat-1', 0)
  expect(messages.map((stored) => stored.id)).toEqual(['m1', 'm2'])

  // Another user sees none of them.
  const other = await signIn(await newUser())
  expect((await other.chats.list(0)).chats).toEqual([])
})

test('a file attached in a chat stays stored until the chat is deleted', async () => {
  const userId = await newUser()
  const session = await signIn(userId)
  const text = 'a chapter attached to a question'
  const file = { hash: hex(sha256(utf8(text))), bytes: utf8(text) }
  await session.files.uploadBatch([file])
  await session.chats.append('chat-1', [message('m1', [file.hash])])
  const collect = () =>
    collectFiles({
      pool,
      files: server.files!,
      referencedFiles: (id) => server.libraries.referencedFiles(id),
      now: () => Date.now() + FILE_GRACE_MS + 60_000,
      userIds: [userId],
    })

  expect(await collect()).toBe(0)
  await session.chats.remove('chat-1')
  expect(await collect()).toBe(1)
})
