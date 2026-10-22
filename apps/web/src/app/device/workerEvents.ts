import type { Activity, AnswerEvent, RunRecord } from '@keiko/commands'
import type { SyncProgress } from '@keiko/data'
import type { DeviceChange } from '@/shared/lib/device/types'
import type { Changed, Event } from '../worker/protocol/messages'

type DownloadProgress = { done: number; total: number }

function listeners<L>() {
  const set = new Set<L>()
  return {
    set,
    add(listener: L) {
      set.add(listener)
      return () => void set.delete(listener)
    },
  }
}

export function workerEvents() {
  const change = listeners<(change: DeviceChange) => void>()
  const run = listeners<(record: RunRecord) => void>()
  const activity = listeners<(activity: Activity) => void>()
  const download = listeners<(progress: DownloadProgress) => void>()
  const sync = listeners<(progress: SyncProgress | null) => void>()
  const answer = listeners<(chatId: string, seq: number, event: AnswerEvent) => void>()

  return {
    onChange: change.add,
    onRun: run.add,
    onActivity: activity.add,
    onDownload: download.add,
    onSyncProgress: sync.add,
    onAnswer: answer.add,
    changed(message: Changed) {
      const tables = { tables: new Set(message.tables), reset: message.reset }
      for (const listener of change.set) listener(tables)
    },
    event(message: Event) {
      if (message.topic === 'run') {
        for (const listener of run.set) listener(message.payload as RunRecord)
      } else if (message.topic === 'sync') {
        for (const listener of sync.set) listener(message.payload as SyncProgress | null)
      } else if (message.topic === 'answer') {
        const said = message.payload as { chatId: string; seq: number; event: AnswerEvent }
        for (const listener of answer.set) listener(said.chatId, said.seq, said.event)
      } else if (message.topic === 'download') {
        for (const listener of download.set) listener(message.payload as DownloadProgress)
      } else {
        for (const listener of activity.set) listener(message.payload as Activity)
      }
    },
  }
}

export type WorkerEvents = ReturnType<typeof workerEvents>
