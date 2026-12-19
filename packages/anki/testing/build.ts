import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { zstdCompressSync } from 'node:zlib'
import { zipSync, strToU8 } from 'fflate'
import type {
  AnkiBatch,
  AnkiCard,
  AnkiDeck,
  AnkiNoteType,
  AnkiPreset,
  AnkiReview,
  AnkiSettings,
  ByteSource,
  Generation,
} from '../src/index.ts'
import {
  COL_TABLE,
  contentStatements,
  legacyColStatement,
  proto,
  SHARED_TABLES,
  type ProtoField as Field,
} from '../src/write.ts'

/** In any generation, as Anki lays it out; the reader must give the description back. */
export interface Collection {
  settings: AnkiSettings
  noteTypes: AnkiNoteType[]
  decks: AnkiDeck[]
  presets: AnkiPreset[]
  content: AnkiBatch
  /** Rows the reader must skip: deleted cards' log (Anki keeps it), and cards whose note is missing. */
  unreachable: { cards: AnkiCard[]; reviews: AnkiReview[] }
  media: { name: string; data: Uint8Array }[]
}

export function bytesSource(bytes: Uint8Array): ByteSource {
  return {
    size: bytes.length,
    read: async (offset, length) => bytes.slice(offset, offset + length),
  }
}

/** With Anki's `unicase` collation, which the reader's opener must cope with. */
const LATEST_TABLES = [
  'CREATE TABLE notetypes (id integer NOT NULL PRIMARY KEY, name text NOT NULL COLLATE unicase, ' +
    'mtime_secs integer NOT NULL, usn integer NOT NULL, config blob NOT NULL)',
  'CREATE TABLE fields (ntid integer NOT NULL, ord integer NOT NULL, ' +
    'name text NOT NULL COLLATE unicase, config blob NOT NULL, PRIMARY KEY (ntid, ord)) without rowid',
  'CREATE TABLE templates (ntid integer NOT NULL, ord integer NOT NULL, ' +
    'name text NOT NULL COLLATE unicase, mtime_secs integer NOT NULL, usn integer NOT NULL, ' +
    'config blob NOT NULL, PRIMARY KEY (ntid, ord)) without rowid',
  'CREATE TABLE decks (id integer PRIMARY KEY NOT NULL, name text NOT NULL COLLATE unicase, ' +
    'mtime_secs integer NOT NULL, usn integer NOT NULL, common blob NOT NULL, kind blob NOT NULL)',
  'CREATE TABLE deck_config (id integer PRIMARY KEY NOT NULL, name text NOT NULL COLLATE unicase, ' +
    'mtime_secs integer NOT NULL, usn integer NOT NULL, config blob NOT NULL)',
  'CREATE TABLE config (KEY text NOT NULL PRIMARY KEY, usn integer NOT NULL, ' +
    'mtime_secs integer NOT NULL, val blob NOT NULL) without rowid',
]

async function collectionFile(collection: Collection, generation: Generation): Promise<Uint8Array> {
  const latest = generation === 'latest'
  const dir = await mkdtemp(join(tmpdir(), 'keiko-anki-build-'))
  try {
    const file = join(dir, 'collection')
    // Unicase is declared, not used: SQLite only needs it to read, which this never does.
    const db = new DatabaseSync(file, { defensive: false })
    const run = (sql: string, ...values: SQLInputValue[]) => db.prepare(sql).run(...values)
    for (const sql of [COL_TABLE, ...SHARED_TABLES]) db.exec(sql)
    const { settings } = collection
    const conf = { rollover: settings.rolloverHour, schedVer: settings.schedulerVersion }
    if (latest) {
      // Created without the collation, then declared with it, as Anki's files have it.
      for (const sql of LATEST_TABLES) db.exec(sql.replaceAll(' COLLATE unicase', ''))
      writeLatestSetup(collection, run)
      for (const [key, value] of Object.entries({ ...conf, fsrs: settings.fsrs })) {
        run('INSERT INTO config VALUES (?, 0, 0, ?)', key, strToU8(JSON.stringify(value)))
      }
      run(
        "INSERT INTO col VALUES (1, ?, 0, 0, 18, 0, 0, 0, '', '', '', '', '')",
        settings.createdAt,
      )
    } else {
      const [sql, params] = legacyColStatement({ ...collection, ...collection.content })
      run(sql, ...params)
      if (generation === 'legacy1') stringNoteTypeIds(db)
    }
    for (const [sql, params] of contentStatements({
      ...collection.content,
      cards: [...collection.content.cards, ...collection.unreachable.cards],
      reviews: [...collection.content.reviews, ...collection.unreachable.reviews],
    }))
      run(sql, ...params)
    if (latest) {
      db.exec('PRAGMA writable_schema = ON')
      for (const sql of LATEST_TABLES) {
        const name = /CREATE TABLE (\w+)/.exec(sql)![1]!
        run("UPDATE sqlite_master SET sql = ? WHERE type = 'table' AND name = ?", sql, name)
      }
      db.exec('PRAGMA writable_schema = OFF')
    }
    db.close()
    return new Uint8Array(await readFile(file))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

type Run = (sql: string, ...values: SQLInputValue[]) => unknown

function writeLatestSetup({ noteTypes, decks, presets }: Collection, run: Run) {
  for (const type of noteTypes) {
    const config = proto([
      [1, type.kind === 'cloze' ? 1 : 0],
      [2, type.sortField],
      [3, type.css],
    ])
    run('INSERT INTO notetypes VALUES (?, ?, ?, 0, ?)', type.id, type.name, type.modified, config)
    for (const field of type.fields) {
      const fieldConfig = proto([
        [5, field.description],
        [6, field.plainText],
      ])
      run('INSERT INTO fields VALUES (?, ?, ?, ?)', type.id, field.ord, field.name, fieldConfig)
    }
    for (const template of type.templates) {
      const templateConfig = proto([
        [1, template.front],
        [2, template.back],
      ])
      run(
        'INSERT INTO templates VALUES (?, ?, ?, 0, 0, ?)',
        type.id,
        template.ord,
        template.name,
        templateConfig,
      )
    }
  }
  for (const deck of decks) {
    const kind = deck.filtered
      ? proto([[2, proto([[1, deck.reschedule]])]])
      : proto([
          [
            1,
            proto([
              [1, deck.presetId ?? 1],
              [4, deck.description],
              ...(deck.reviewLimit === null ? [] : [[6, deck.reviewLimit] as Field]),
              ...(deck.newLimit === null ? [] : [[7, deck.newLimit] as Field]),
            ]),
          ],
        ])
    run(
      'INSERT INTO decks VALUES (?, ?, 0, 0, ?, ?)',
      deck.id,
      deck.path.join('\u001f'),
      new Uint8Array(),
      kind,
    )
  }
  for (const preset of presets) {
    const config = proto([
      [1, preset.learnSteps],
      [2, preset.relearnSteps],
      [6, preset.fsrsParams],
      [9, preset.newPerDay],
      [10, preset.reviewsPerDay],
      [11, 'float', preset.initialEase],
      [12, 'float', preset.easyMultiplier],
      [13, 'float', preset.hardMultiplier],
      [14, 'float', preset.lapseMultiplier],
      [15, 'float', preset.intervalMultiplier],
      [16, preset.maxInterval],
      [17, preset.minimumLapseInterval],
      [18, preset.graduatingGood],
      [19, preset.graduatingEasy],
      [20, preset.newCardOrder === 'random' ? 1 : 0],
      [27, preset.buryNew],
      [28, preset.buryReviews],
      [29, preset.buryInterdayLearning],
      [37, 'float', preset.desiredRetention],
    ])
    run('INSERT INTO deck_config VALUES (?, ?, 0, 0, ?)', preset.id, preset.name, config)
  }
}

function stringNoteTypeIds(db: DatabaseSync) {
  const { models } = db.prepare('SELECT models FROM col').get() as { models: string }
  const parsed = JSON.parse(models) as Record<string, { id: unknown }>
  for (const model of Object.values(parsed)) model.id = String(model.id)
  db.prepare('UPDATE col SET models = ?').run(JSON.stringify(parsed))
}

/** Legacy 1 has no `meta`; Legacy 2 and Latest carry one, and the placeholder `collection.anki2`. */
export async function buildPackage(
  collection: Collection,
  generation: Generation,
  /** `wal`: as Anki's desktop app keeps it. */
  { wal = false }: { wal?: boolean } = {},
): Promise<Uint8Array> {
  const latest = generation === 'latest'
  const database = await collectionFile(collection, generation)
  if (wal) {
    database[18] = 2
    database[19] = 2
  }
  const files: Record<string, Uint8Array> = {}
  if (generation === 'legacy1') {
    files['collection.anki2'] = database
  } else {
    files['meta'] = proto([[1, latest ? 3 : 2]])
    files[latest ? 'collection.anki21b' : 'collection.anki21'] = latest ? zstd(database) : database
    files['collection.anki2'] = strToU8('placeholder: please update Anki')
  }
  collection.media.forEach(({ data }, index) => {
    files[String(index)] = latest ? zstd(data) : data
  })
  files['media'] = latest
    ? zstd(
        proto(
          collection.media.map(({ name, data }) => [
            1,
            proto([
              [1, name],
              [2, data.length],
            ]),
          ]),
        ),
      )
    : strToU8(JSON.stringify(Object.fromEntries(collection.media.map(({ name }, i) => [i, name]))))
  return zipSync(files)
}

function zstd(data: Uint8Array): Uint8Array {
  return new Uint8Array(zstdCompressSync(data))
}
