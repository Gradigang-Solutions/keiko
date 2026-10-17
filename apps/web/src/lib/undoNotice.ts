/** An undo or a redo done from this page, and the command it took back or did again. */
export interface UndoNotice {
  kind: 'undo' | 'redo'
  commandId: string
}

const listeners = new Set<(notice: UndoNotice) => void>()

/** Says an undo or redo happened (the page's `bus.execute` does, whoever asked for it). */
export function noticeUndo(notice: UndoNotice): void {
  for (const listener of listeners) listener(notice)
}

/** Follows the undos and redos done from this page; returns the way to stop. */
export function onUndoNotice(listener: (notice: UndoNotice) => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
