import { serve } from '@hono/node-server'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import type { AddressInfo } from 'node:net'
import { expect, test } from 'vitest'
import { connectTo } from '../../mcp/test/images.ts'
import { stopServing } from '../src/stop.ts'

test('a stop ends the streams MCP clients wait on, lets a request finish and cuts a stuck one', async () => {
  const stopping = new AbortController()
  const { endpoint } = await connectTo({ stopping: stopping.signal })
  const started = new Set<string>()
  const answer = async (request: Request) => {
    const { pathname } = new URL(request.url)
    if (pathname === '/mcp') return endpoint(request)
    started.add(pathname)
    await new Promise((resolve) => setTimeout(resolve, pathname === '/slow' ? 200 : 60_000))
    return new Response('finished')
  }
  const listening = async () => {
    const server = serve({ fetch: answer, port: 0 })
    await new Promise((resolve) => server.once('listening', resolve))
    return { server, url: `http://localhost:${(server.address() as AddressInfo).port}` }
  }
  const { server, url } = await listening()
  const client = new Client(
    { name: 'test', version: '1.0.0' },
    { versionNegotiation: { mode: 'auto' } },
  )
  await client.connect(new StreamableHTTPClientTransport(new URL(`${url}/mcp`)))
  await client.listen({ toolsListChanged: true })
  const slow = fetch(`${url}/slow`).then((response) => response.text())
  await expect.poll(() => started.has('/slow')).toBe(true)

  const from = Date.now()
  await stopServing(server, { endStreams: () => stopping.abort(), graceMs: 3000 })
  expect(Date.now() - from).toBeLessThan(1500)
  expect(await slow).toBe('finished')

  const second = await listening()
  const stuck = fetch(`${second.url}/stuck`).then(
    () => 'answered',
    () => 'cut',
  )
  await expect.poll(() => started.has('/stuck')).toBe(true)
  await stopServing(second.server, { endStreams: () => undefined, graceMs: 100 })
  expect(await stuck).toBe('cut')
})
