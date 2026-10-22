import type { Bus, createAnswers } from '@keiko/commands'
import { pictureFileOf, type Chats } from '@keiko/core'
import type { SqliteStore } from '@keiko/store-sqlite'
import type { DeviceFiles } from './files/deviceFiles'
import { changeForwarder } from './changeForwarder'
import { post } from './pageCalls'

export function afterRuns({
  bus,
  store,
  files,
  chats,
  answers,
}: {
  bus: Bus
  store: SqliteStore
  files: DeviceFiles
  chats: Chats
  answers: ReturnType<typeof createAnswers>
}) {
  store.subscribe(changeForwarder(bus))
  bus.onRun((record) => post({ type: 'event', topic: 'run', payload: record }))
  // The account's picture stays: only its account row names it.
  bus.onRun((record) => {
    if (record.status !== 'ok' || !record.effects.includes('freesFiles')) return
    void (async () => {
      const picture = pictureFileOf((await store.get('account', 'device'))?.image)
      await files.prune(store, [...(picture ? [picture] : []), ...(await chats.files())])
    })().catch((error: unknown) => console.error('Letting go of unused files failed', error))
  })
  // An aborted import's notes are removed by their import's id, so its package can go.
  bus.onRun((record) => {
    if (record.status !== 'ok' || !record.effects.includes('endsImport')) return
    files
      .dropPackages(store)
      .catch((error: unknown) => console.error('Letting go of an import’s package failed', error))
  })
  bus.onRun((record) => {
    if (record.status !== 'ok') return
    if (
      record.tables.length > 0 ||
      record.effects.includes('undo') ||
      record.effects.includes('redo')
    )
      post({ type: 'changed', tables: ['history'], reset: false })
  })
  bus.onActivity((activity) => post({ type: 'event', topic: 'activity', payload: activity }))
  chats.subscribe(() => post({ type: 'changed', tables: ['chats'], reset: false }))
  answers.subscribe((chatId, seq, event) =>
    post({ type: 'event', topic: 'answer', payload: { chatId, seq, event } }),
  )
}
