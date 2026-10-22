import type { CommandId, CommandMap } from '@keiko/commands'
import { createContext, useContext } from 'react'

export interface Reach {
  cards: number
  decks: number
}

export type Actor = 'user' | 'palette'

export interface LongChanges {
  /** False when the user cancelled (nothing changed); other failures throw. */
  run<K extends CommandId>(
    id: K,
    params: CommandMap[K]['params'],
    options?: { actor?: Actor; confirmed?: boolean },
  ): Promise<boolean>
  runShown<K extends CommandId>(
    id: K,
    params: CommandMap[K]['params'],
    reach: Reach,
  ): Promise<boolean>
  showing: boolean
}

export const LongChangesContext = createContext<LongChanges | null>(null)

export function useLongChanges(): LongChanges {
  const changes = useContext(LongChangesContext)
  if (!changes) throw new Error('useLongChanges outside LongChangesProvider')
  return changes
}
