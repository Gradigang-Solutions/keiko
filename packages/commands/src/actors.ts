import type { Actor } from '@keiko/core'
import type { Flag } from './define.ts'

/** AI and MCP: callers whose data changes become proposals and who can't see hidden commands. */
export function isExternal(actor: Actor): actor is 'ai' | 'mcp' {
  return actor === 'ai' || actor === 'mcp'
}

/** H commands are hidden from AI/MCP, and so are destructive ones (docs/commands/README.md). */
export function isHiddenFrom(flags: readonly Flag[]): boolean {
  return flags.includes('H') || flags.includes('D')
}
