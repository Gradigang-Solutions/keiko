import type { Actor } from '@keiko/core'

/** AI and MCP: callers whose data changes become proposals and who can't run `never` commands. */
export function isExternal(actor: Actor): actor is 'ai' | 'mcp' {
  return actor === 'ai' || actor === 'mcp'
}
