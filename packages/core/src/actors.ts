/** Who calls a command. */
export const actors = ['user', 'shortcut', 'palette', 'ai', 'mcp'] as const
export type Actor = (typeof actors)[number]
