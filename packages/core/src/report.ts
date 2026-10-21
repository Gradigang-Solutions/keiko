// Never throws: an unhandled rejection would stop a Node host (MCP, server).
export function reportError(error: unknown): void {
  const { console } = globalThis as { console?: { error(...data: unknown[]): void } }
  console?.error(error)
}
