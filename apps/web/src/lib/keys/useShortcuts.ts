import type { CommandId } from '@keiko/commands'
import { useMemo } from 'react'
import { useQuery } from '@/lib/read/useQuery'

export function useShortcuts(scope = 'global'): ReadonlyMap<string, string> {
  const commands = useQuery('command.list', {})
  return useMemo(
    () =>
      new Map(
        (commands ?? []).filter((c) => c.keys && c.keysScope === scope).map((c) => [c.keys!, c.id]),
      ),
    [commands, scope],
  )
}

export function useCommandKeys(id: CommandId): string | undefined {
  const commands = useQuery('command.list', {}, [], true)
  return commands?.find((command) => command.id === id)?.keys
}
