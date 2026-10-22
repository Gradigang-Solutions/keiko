// `old`: made too long ago to undo unseen; `changed`: its rows changed since and it left the history.
export interface UndoNotice {
  kind: 'undo' | 'redo'
  status: 'done' | 'old' | 'changed'
  commandId: string
  at?: number
}

const listeners = new Set<(notice: UndoNotice) => void>()

export function noticeUndo(notice: UndoNotice): void {
  for (const listener of listeners) listener(notice)
}

export function onUndoNotice(listener: (notice: UndoNotice) => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
