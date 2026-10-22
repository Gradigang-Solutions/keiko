import { createContext, useContext } from 'react'

export const undoScopeOf = (sessionId: string) => `review:${sessionId}`

export const ReviewUndo = createContext<{ undoScope: string; undo: () => void } | null>(null)

export function useReviewStep() {
  const scope = useContext(ReviewUndo)
  return scope ? { undoScope: scope.undoScope } : {}
}
