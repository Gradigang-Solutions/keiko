import type { TestSyncServer } from '@keiko/data'

export const DROPPED = 'The connection dropped'

/** The server behind a network whose calls `wrap` replaces. */
export function through(
  server: TestSyncServer,
  wrap: (
    inner: ReturnType<TestSyncServer['forUser']>,
  ) => Partial<ReturnType<TestSyncServer['forUser']>>,
): TestSyncServer {
  return {
    ...server,
    forUser(userId) {
      const inner = server.forUser(userId)
      return { ...inner, ...wrap(inner) }
    },
  }
}
