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

/**
 * Writes Anki packages for tests: a collection described in the reader's own model, in any
 * generation, as Anki lays it out (schema 11 with JSON in `col`, or schema 18 with protobuf
 * blobs and zstd). The reader must give the description back.
 */
export interface Collection {
  settings: AnkiSettings
  noteTypes: AnkiNoteType[]
  decks: AnkiDeck[]
  presets: AnkiPreset[]
  content: AnkiBatch
  /**
   * Rows the reader must skip: log entries of deleted cards (Anki keeps them), and cards whose
   * note is missing (a broken collection), with their log.
   */
  unreachable: { cards: AnkiCard[]; reviews: AnkiReview[] }
  media: { name: string; data: Uint8Array }[]
}

export function bytesSource(bytes: Uint8Array): ByteSource {
  return {
    size: bytes.length,
    read: async (offset, length) => bytes.slice(offset, offset + length),
  }
}

// --- protobuf writing (the reader's field numbers, from Anki's .proto files) ---

type Field = [number, number | boolean | string | Uint8Array | number[] | 'float', number?]

function varint(value: bigint): number[] {
  const out: number[] = []
  let rest = BigInt.asUintN(64, value)
  do {
    const byte = Number(rest & 0x7fn)
    rest >>= 7n
    out.push(rest > 0n ? byte | 0x80 : byte)
  } while (rest > 0n)
  return out
}

function float32(value: number): number[] {
  const data = new DataView(new ArrayBuffer(4))
  data.setFloat32(0, value, true)
  return [...new Uint8Array(data.buffer)]
}

/** A message from `[field, value]` pairs; a number after `'float'` is written as a float. */
function proto(fields: readonly Field[]): Uint8Array {
  const out: number[] = []
  const lengthDelimited = (field: number, bytes: Uint8Array | number[]) => {
    out.push(...varint(BigInt((field << 3) | 2)), ...varint(BigInt(bytes.length)), ...bytes)
  }
  for (const [field, value, floatValue] of fields) {
    if (value === 'float') {
      out.push(...varint(BigInt((field << 3) | 5)), ...float32(floatValue ?? 0))
    } else if (typeof value === 'number' || typeof value === 'boolean') {
      out.push(...varint(BigInt(field << 3)), ...varint(BigInt(Number(value))))
    } else if (typeof value === 'string') {
      lengthDelimited(field, strToU8(value))
    } else if (Array.isArray(value)) {
      lengthDelimited(field, value.flatMap(float32))
    } else {
      lengthDelimited(field, value)
    }
  }
  return new Uint8Array(out)
}

// --- the collection database ---

const SHARED_TABLES = [
  'CREATE TABLE notes (id integer PRIMARY KEY, guid text NOT NULL, mid integer NOT NULL, ' +
    'mod integer NOT NULL, usn integer NOT NULL, tags text NOT NULL, flds text NOT NULL, ' +
    'sfld integer NOT NULL, csum integer NOT NULL, flags integer NOT NULL, data text NOT NULL)',
  'CREATE TABLE cards (id integer PRIMARY KEY, nid integer NOT NULL, did integer NOT NULL, ' +
    'ord integer NOT NULL, mod integer NOT NULL, usn integer NOT NULL, type integer NOT NULL, ' +
    'queue integer NOT NULL, due integer NOT NULL, ivl integer NOT NULL, factor integer NOT NULL, ' +
    'reps integer NOT NULL, lapses integer NOT NULL, left integer NOT NULL, odue integer NOT NULL, ' +
    'odid integer NOT NULL, flags integer NOT NULL, data text NOT NULL)',
  'CREATE TABLE revlog (id integer PRIMARY KEY, cid integer NOT NULL, usn integer NOT NULL, ' +
    'ease integer NOT NULL, ivl integer NOT NULL, lastIvl integer NOT NULL, factor integer NOT NULL, ' +
    'time integer NOT NULL, type integer NOT NULL)',
  'CREATE INDEX ix_cards_nid ON cards (nid)',
  'CREATE INDEX ix_revlog_cid ON revlog (cid)',
]

const COL =
  'CREATE TABLE col (id integer PRIMARY KEY, crt integer NOT NULL, mod integer NOT NULL, ' +
  'scm integer NOT NULL, ver integer NOT NULL, dty integer NOT NULL, usn integer NOT NULL, ' +
  'ls integer NOT NULL, conf text NOT NULL, models text NOT NULL, decks text NOT NULL, ' +
  'dconf text NOT NULL, tags text NOT NULL)'

/** Schema 18's tables, with Anki's `unicase` collation (the reader's opener must cope). */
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

const reviewTypes = ['learning', 'review', 'relearning', 'filtered', 'manual', 'rescheduled']

async function collectionFile(collection: Collection, latest: boolean): Promise<Uint8Array> {
  const dir = await mkdtemp(join(tmpdir(), 'keiko-anki-build-'))
  try {
    const file = join(dir, 'collection')
    // Unicase is declared, not used: SQLite only needs it to read, which this never does.
    const db = new DatabaseSync(file, { defensive: false })
    const run = (sql: string, ...values: SQLInputValue[]) => db.prepare(sql).run(...values)
    for (const sql of [COL, ...SHARED_TABLES]) db.exec(sql)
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
      const legacy = legacySetup(collection)
      run(
        "INSERT INTO col VALUES (1, ?, 0, 0, 11, 0, 0, 0, ?, ?, ?, ?, '{}')",
        settings.createdAt,
        JSON.stringify(settings.fsrs ? { ...conf, fsrs: true } : conf),
        JSON.stringify(legacy.models),
        JSON.stringify(legacy.decks),
        JSON.stringify(legacy.dconf),
      )
    }
    writeContent(
      {
        ...collection.content,
        cards: [...collection.content.cards, ...collection.unreachable.cards],
        reviews: [...collection.content.reviews, ...collection.unreachable.reviews],
      },
      run,
    )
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

function writeContent({ notes, cards, reviews }: AnkiBatch, run: Run) {
  for (const note of notes) {
    run(
      "INSERT INTO notes VALUES (?, ?, ?, ?, 0, ?, ?, 0, 0, 0, '')",
      note.id,
      note.guid,
      note.noteTypeId,
      note.modified,
      note.tags.length ? ` ${note.tags.join(' ')} ` : '',
      note.fields.join('\u001f'),
    )
  }
  for (const card of cards) {
    const data: Record<string, number> = {}
    if (card.memory) Object.assign(data, { s: card.memory.stability, d: card.memory.difficulty })
    if (card.desiredRetention !== null) data['dr'] = card.desiredRetention
    if (card.originalPosition !== null) data['pos'] = card.originalPosition
    run(
      'INSERT INTO cards VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)',
      card.id,
      card.noteId,
      card.deckId,
      card.ord,
      card.modified,
      card.type,
      card.queue,
      card.due,
      card.interval,
      Math.round(card.ease * 1000),
      card.reps,
      card.lapses,
      card.originalDue,
      card.originalDeckId,
      card.flag,
      JSON.stringify(data),
    )
  }
  for (const review of reviews) {
    run(
      'INSERT INTO revlog VALUES (?, ?, 0, ?, ?, ?, ?, ?, ?)',
      review.id,
      review.cardId,
      review.button,
      review.interval,
      review.lastInterval,
      review.factor,
      review.durationMs,
      reviewTypes.indexOf(review.kind),
    )
  }
}

function legacySetup({ noteTypes, decks, presets }: Collection) {
  const models = Object.fromEntries(
    noteTypes.map((type) => [
      String(type.id),
      {
        id: type.id,
        name: type.name,
        type: type.kind === 'cloze' ? 1 : 0,
        mod: type.modified,
        sortf: type.sortField,
        css: type.css,
        flds: type.fields.map((field) => ({ ...field, font: 'Arial', size: 20 })),
        tmpls: type.templates.map((template) => ({
          name: template.name,
          ord: template.ord,
          qfmt: template.front,
          afmt: template.back,
        })),
      },
    ]),
  )
  const deckMap = Object.fromEntries(
    decks.map((deck) => [
      String(deck.id),
      {
        id: deck.id,
        name: deck.path.join('::'),
        desc: deck.description,
        dyn: deck.filtered ? 1 : 0,
        ...(deck.filtered ? { resched: deck.reschedule } : { conf: deck.presetId }),
        newLimit: deck.newLimit,
        reviewLimit: deck.reviewLimit,
      },
    ]),
  )
  const dconf = Object.fromEntries(
    presets.map((preset) => [
      String(preset.id),
      {
        id: preset.id,
        name: preset.name,
        new: {
          delays: preset.learnSteps,
          perDay: preset.newPerDay,
          initialFactor: Math.round(preset.initialEase * 1000),
          ints: [preset.graduatingGood, preset.graduatingEasy, 0],
          bury: preset.buryNew,
          order: preset.newCardOrder === 'random' ? 0 : 1,
        },
        lapse: {
          delays: preset.relearnSteps,
          mult: preset.lapseMultiplier,
          minInt: preset.minimumLapseInterval,
        },
        rev: {
          perDay: preset.reviewsPerDay,
          ease4: preset.easyMultiplier,
          hardFactor: preset.hardMultiplier,
          ivlFct: preset.intervalMultiplier,
          maxIvl: preset.maxInterval,
          bury: preset.buryReviews,
        },
        buryInterdayLearning: preset.buryInterdayLearning,
        desiredRetention: preset.desiredRetention,
        fsrsParams6: preset.fsrsParams,
      },
    ]),
  )
  return { models, decks: deckMap, dconf }
}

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

// --- the package ---

/**
 * An `.apkg` of `generation`. Legacy 1 has no `meta`; Legacy 2 and Latest carry one, and the
 * placeholder `collection.anki2` Anki writes beside them.
 */
export async function buildPackage(
  collection: Collection,
  generation: Generation,
): Promise<Uint8Array> {
  const latest = generation === 'latest'
  const database = await collectionFile(collection, latest)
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
