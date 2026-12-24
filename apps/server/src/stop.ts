import type { ServerType } from '@hono/node-server'

const IDLE_CHECK_MS = 50

export async function stopServing(
  server: ServerType,
  { endStreams, graceMs }: { endStreams(): void; graceMs: number },
): Promise<void> {
  endStreams()
  const closeIdle = setInterval(() => {
    if ('closeIdleConnections' in server) server.closeIdleConnections()
  }, IDLE_CHECK_MS)
  const cut = setTimeout(() => {
    if ('closeAllConnections' in server) server.closeAllConnections()
  }, graceMs)
  await new Promise<void>((resolve) => server.close(() => resolve()))
  clearInterval(closeIdle)
  clearTimeout(cut)
}
