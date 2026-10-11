/**
 * Reports an error nobody can be handed (a listener's, after its commit) without throwing or
 * rejecting: an unhandled rejection would stop a Node host (MCP, server). Reached through
 * `globalThis`, as core has no DOM or Node types.
 */
export function reportError(error: unknown): void {
  const { console } = globalThis as { console?: { error(...data: unknown[]): void } }
  console?.error(error)
}
