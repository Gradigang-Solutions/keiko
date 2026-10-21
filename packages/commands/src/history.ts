import {
  isSynced,
  ownFields,
  sameJson,
  type JsonValue,
  type Row,
  type RowChange,
  type Store,
  type TableName,
  type Transaction,
  type WritableTable,
} from '@keiko/core'
import { subjectOf } from './app/steps.ts'
import type { HistoryStep, LongRun, UndoHistory } from './define.ts'

export interface HistoryEntry {
  runId: string
  commandId: string
  changes: RowChange[]
  scope?: string
  at: number
}

/** An older step is out of mind: undone only when named (`app.undo`'s `runId`). */
export const RECENT_STEP_MS = 10 * 60_000

/**
 * In the library's meta, which never syncs: the index (both stacks' run ids) here, each entry
 * under its own key, written once.
 */
export const UNDO_HISTORY = 'undoHistory'
const entryKey = (runId: string) => `${UNDO_HISTORY}:${runId}`
const HISTORY_FORMAT = 6

export interface KeptHistory {
  undo: HistoryEntry[]
  redo: HistoryEntry[]
}

/** An index of another format is dropped. */
export async function loadUndoHistory(store: Store): Promise<KeptHistory> {
  const index = (await store.meta(UNDO_HISTORY)) as
    { v: number; undo: string[]; redo: string[] } | undefined
  if (index?.v !== HISTORY_FORMAT) return { undo: [], redo: [] }
  const read = async (runIds: string[]) => {
    const entries: HistoryEntry[] = []
    for (const runId of runIds) {
      const entry = await store.meta(entryKey(runId))
      if (entry !== undefined) entries.push(entry as unknown as HistoryEntry)
    }
    return entries
  }
  return { undo: await read(index.undo), redo: await read(index.redo) }
}

/**
 * The device's own tables are left out: only this device writes them, some in runs that leave no
 * step. So are derived fields (a card's copy of its note's tags): `derive` puts them right after.
 */
async function holds(tx: Transaction, changes: readonly RowChange[], side: 'before' | 'after') {
  const byTable = new Map<TableName, RowChange[]>()
  for (const change of changes) {
    if (!isSynced(change.table)) continue
    const list = byTable.get(change.table) ?? []
    list.push(change)
    byTable.set(change.table, list)
  }
  for (const [table, list] of byTable) {
    const rows = await tx.getMany(
      table,
      list.map((change) => change.id),
    )
    const differs = (change: RowChange, row: object | null) =>
      !sameJson(ownFields(table, row), ownFields(table, change[side]))
    if (list.some((change, i) => differs(change, rows[i] ?? null))) return false
  }
  return true
}

/**
 * Writes nothing and returns false when the rows changed since (a synced edit), which writing back
 * would overwrite.
 */
export async function writeBack(
  tx: Transaction,
  changes: readonly RowChange[],
  side: 'before' | 'after',
): Promise<boolean> {
  if (!(await holds(tx, changes, side === 'before' ? 'after' : 'before'))) return false
  for (const change of side === 'before' ? changes.toReversed() : changes) {
    const row = change[side]
    const table = change.table as WritableTable
    if (row) await tx.put(table, row as Row<WritableTable>)
    else await tx.delete(table, change.id)
  }
  return true
}

function stepOf(entry: HistoryEntry): HistoryStep {
  const counts = new Map<TableName, number>()
  for (const change of entry.changes) {
    counts.set(change.table, (counts.get(change.table) ?? 0) + 1)
  }
  const subject = subjectOf(entry.changes)
  return {
    runId: entry.runId,
    commandId: entry.commandId,
    at: entry.at,
    ...(entry.scope ? { scope: entry.scope } : {}),
    ...(subject ? { subject } : {}),
    rows: [...counts].map(([table, count]) => ({ table, count })),
  }
}

export interface UndoHistoryOptions {
  store: Store
  /** Keeps the history in the library's meta (never synced), so it outlives a reload. */
  kept?: KeptHistory
  limit: number
  now(): number
  onError(error: unknown): void
  /** Writes one side of a step back in a run of its own; false when its rows changed since. */
  restore(changes: readonly RowChange[], side: 'before' | 'after', long?: LongRun): Promise<boolean>
}

export interface DeviceHistory {
  readonly history: UndoHistory
  push(entry: HistoryEntry): Promise<void>
  clear(): Promise<void>
}

export function createUndoHistory(options: UndoHistoryOptions): DeviceHistory {
  const { store, kept, limit, now, onError, restore } = options
  const undoStack: HistoryEntry[] = [...(kept?.undo ?? [])]
  const redoStack: HistoryEntry[] = [...(kept?.redo ?? [])]
  const written = new Set([...undoStack, ...redoStack].map((entry) => entry.runId))

  /** One save after another: new entries first, then the index, then the orphaned entries go. */
  let saving = Promise.resolve()
  function keep(): Promise<void> {
    if (!kept) return saving
    const entries = [...undoStack, ...redoStack]
    const index = {
      v: HISTORY_FORMAT,
      undo: undoStack.map((entry) => entry.runId),
      redo: redoStack.map((entry) => entry.runId),
    }
    saving = saving
      .then(async () => {
        for (const entry of entries) {
          if (written.has(entry.runId)) continue
          await store.setMeta(entryKey(entry.runId), entry as unknown as JsonValue)
          written.add(entry.runId)
        }
        await store.setMeta(UNDO_HISTORY, index)
        const live = new Set(entries.map((entry) => entry.runId))
        for (const runId of [...written].filter((id) => !live.has(id))) {
          await store.setMeta(entryKey(runId), undefined)
          written.delete(runId)
        }
      })
      .catch((error: unknown) => onError(error))
    return saving
  }

  function clear() {
    undoStack.length = 0
    redoStack.length = 0
    return keep()
  }

  const history: UndoHistory = {
    clear() {
      void clear()
    },
    canUndo: () => undoStack.length > 0,
    canRedo: () => redoStack.length > 0,
    async undo(long, { scope, runId } = {}) {
      const entry = undoStack.at(-1)
      if (!entry) return null
      if (scope !== undefined && entry.scope !== scope) return null
      if (runId !== undefined && entry.runId !== runId) return null
      const step = { runId: entry.runId, commandId: entry.commandId }
      // A step out of mind is only taken back when named. A screen's own Undo (scoped) reaches only
      // the steps made on it.
      if (runId === undefined && scope === undefined && now() - entry.at > RECENT_STEP_MS) {
        return { status: 'old', ...step, at: entry.at }
      }
      undoStack.pop()
      let restored: boolean
      try {
        restored = await restore(entry.changes, 'before', long)
      } catch (error) {
        undoStack.push(entry)
        throw error
      }
      // Changed since, it can't be undone: it leaves the history.
      if (restored) redoStack.push(entry)
      await keep()
      return { status: restored ? 'undone' : 'changed', ...step }
    },
    async redo(long) {
      const entry = redoStack.pop()
      if (!entry) return null
      let restored: boolean
      try {
        restored = await restore(entry.changes, 'after', long)
      } catch (error) {
        redoStack.push(entry)
        throw error
      }
      if (restored) undoStack.push(entry)
      await keep()
      return {
        status: restored ? 'redone' : 'changed',
        runId: entry.runId,
        commandId: entry.commandId,
      }
    },
    steps: () => ({
      undo: undoStack.toReversed().map(stepOf),
      redo: redoStack.toReversed().map(stepOf),
    }),
  }

  return {
    history,
    push(entry) {
      undoStack.push(entry)
      if (undoStack.length > limit) undoStack.shift()
      redoStack.length = 0
      return keep()
    },
    clear,
  }
}
