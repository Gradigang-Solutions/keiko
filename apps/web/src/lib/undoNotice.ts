/**
 * An undo or a redo asked for on this page, and the command it took back or did again; or, not
 * done, why: the step was made too long ago to undo unseen (`old`, made `at`), or its rows were
 * changed since and it left the history (`changed`).
 */
export interface UndoNotice {
  kind: 'undo' | 'redo'
  status: 'done' | 'old' | 'changed'
  commandId: string
  at?: number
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
