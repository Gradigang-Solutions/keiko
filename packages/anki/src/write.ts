import { strToU8, zipSync } from 'fflate'
import type {
  AnkiCard,
  AnkiDeck,
  AnkiNote,
  AnkiNoteType,
  AnkiPreset,
  AnkiReview,
  AnkiSettings,
} from './model.ts'
import type { SqlValue } from './source.ts'

/** What an exported package holds, in the reader's own model (it reads it back the same). */
export interface AnkiExport {
  settings: AnkiSettings
  noteTypes: AnkiNoteType[]
  decks: AnkiDeck[]
  presets: AnkiPreset[]
  notes: AnkiNote[]
  cards: AnkiCard[]
  reviews: AnkiReview[]
  /** The files fields refer to, by name. */
  media: { name: string; data: Uint8Array }[]
}

/** A new, empty SQLite database to write, and its bytes once written. */
export interface WritableSqlite {
  exec(sql: string): Promise<void>
  run(sql: string, params: readonly SqlValue[]): Promise<void>
  bytes(): Promise<Uint8Array>
  close(): Promise<void>
}

/** Makes a new database: each platform provides one (Node, SQLite's WebAssembly build on the web). */
export type CreateSqlite = () => Promise<WritableSqlite>

// --- protobuf writing (the reader's field numbers, from Anki's .proto files) ---

export type ProtoField = [
  number,
  number | boolean | string | Uint8Array | number[] | 'float',
  number?,
]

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
export function proto(fields: readonly ProtoField[]): Uint8Array {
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

// --- the collection database (schema 11: what Anki 2.1 wrote, and every Anki still imports) ---

/** The tables every schema shares. */
export const SHARED_TABLES = [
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
  'CREATE TABLE graves (usn integer NOT NULL, oid integer NOT NULL, type integer NOT NULL)',
  'CREATE INDEX ix_cards_nid ON cards (nid)',
  'CREATE INDEX ix_revlog_cid ON revlog (cid)',
]

export const COL_TABLE =
  'CREATE TABLE col (id integer PRIMARY KEY, crt integer NOT NULL, mod integer NOT NULL, ' +
  'scm integer NOT NULL, ver integer NOT NULL, dty integer NOT NULL, usn integer NOT NULL, ' +
  'ls integer NOT NULL, conf text NOT NULL, models text NOT NULL, decks text NOT NULL, ' +
  'dconf text NOT NULL, tags text NOT NULL)'

const reviewTypes = ['learning', 'review', 'relearning', 'filtered', 'manual', 'rescheduled']

export type Statement = [sql: string, params: SqlValue[]]

/** The rows of notes, cards and reviews, as every schema stores them. */
export function contentStatements({
  notes,
  cards,
  reviews,
}: Pick<AnkiExport, 'notes' | 'cards' | 'reviews'>): Statement[] {
  const out: Statement[] = []
  for (const note of notes) {
    out.push([
      "INSERT INTO notes VALUES (?, ?, ?, ?, 0, ?, ?, 0, 0, 0, '')",
      [
        note.id,
        note.guid,
        note.noteTypeId,
        note.modified,
        note.tags.length ? ` ${note.tags.join(' ')} ` : '',
        note.fields.join('\u001f'),
      ],
    ])
  }
  for (const card of cards) {
    const data: Record<string, number> = {}
    if (card.memory) Object.assign(data, { s: card.memory.stability, d: card.memory.difficulty })
    if (card.desiredRetention !== null) data['dr'] = card.desiredRetention
    if (card.originalPosition !== null) data['pos'] = card.originalPosition
    out.push([
      'INSERT INTO cards VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)',
      [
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
      ],
    ])
  }
  for (const review of reviews) {
    out.push([
      'INSERT INTO revlog VALUES (?, ?, 0, ?, ?, ?, ?, ?, ?)',
      [
        review.id,
        review.cardId,
        review.button,
        review.interval,
        review.lastInterval,
        review.factor,
        review.durationMs,
        reviewTypes.indexOf(review.kind),
      ],
    ])
  }
  return out
}

/**
 * Note types, decks and presets as schema 11 keeps them: JSON in the `col` row, with every field
 * Anki requires (its `*Schema11` structs), Anki's defaults where Keiko has nothing to say.
 */
export function legacySetup({
  noteTypes,
  decks,
  presets,
}: Pick<AnkiExport, 'noteTypes' | 'decks' | 'presets'>) {
  const models = Object.fromEntries(
    noteTypes.map((type) => [
      String(type.id),
      {
        id: type.id,
        name: type.name,
        type: type.kind === 'cloze' ? 1 : 0,
        mod: type.modified,
        usn: 0,
        sortf: type.sortField,
        did: null,
        css: type.css,
        latexPre: '',
        latexPost: '',
        req: [],
        tags: [],
        vers: [],
        flds: type.fields.map((field) => ({
          ...field,
          sticky: false,
          rtl: false,
          font: 'Arial',
          size: 20,
        })),
        tmpls: type.templates.map((template) => ({
          name: template.name,
          ord: template.ord,
          qfmt: template.front,
          afmt: template.back,
          bqfmt: '',
          bafmt: '',
          did: null,
          bfont: '',
          bsize: 0,
        })),
      },
    ]),
  )
  const today = [0, 0]
  const deckMap = Object.fromEntries(
    decks.map((deck) => [
      String(deck.id),
      {
        id: deck.id,
        mod: 0,
        name: deck.path.join('::'),
        usn: 0,
        lrnToday: today,
        revToday: today,
        newToday: today,
        timeToday: today,
        collapsed: false,
        browserCollapsed: false,
        desc: deck.description,
        dyn: deck.filtered ? 1 : 0,
        ...(deck.filtered
          ? { resched: deck.reschedule, terms: [], separate: true }
          : { conf: deck.presetId ?? 1, extendNew: 0, extendRev: 0 }),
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
        mod: 0,
        name: preset.name,
        usn: 0,
        maxTaken: 60,
        autoplay: true,
        timer: 0,
        replayq: true,
        dyn: false,
        new: {
          bury: preset.buryNew,
          delays: preset.learnSteps,
          initialFactor: Math.round(preset.initialEase * 1000),
          ints: [preset.graduatingGood, preset.graduatingEasy, 0],
          order: preset.newCardOrder === 'random' ? 0 : 1,
          perDay: preset.newPerDay,
        },
        lapse: {
          delays: preset.relearnSteps,
          leechAction: 1,
          leechFails: 8,
          minInt: preset.minimumLapseInterval,
          mult: preset.lapseMultiplier,
        },
        rev: {
          bury: preset.buryReviews,
          ease4: preset.easyMultiplier,
          ivlFct: preset.intervalMultiplier,
          maxIvl: preset.maxInterval,
          perDay: preset.reviewsPerDay,
          hardFactor: preset.hardMultiplier,
        },
        buryInterdayLearning: preset.buryInterdayLearning,
        desiredRetention: preset.desiredRetention,
        fsrsParams6: preset.fsrsParams,
      },
    ]),
  )
  return { models, decks: deckMap, dconf }
}

/** The `col` row of a schema 11 collection. */
export function legacyColStatement(data: AnkiExport): Statement {
  const { settings } = data
  const conf = { rollover: settings.rolloverHour, schedVer: settings.schedulerVersion }
  const legacy = legacySetup(data)
  return [
    "INSERT INTO col VALUES (1, ?, 0, 0, 11, 0, 0, 0, ?, ?, ?, ?, '{}')",
    [
      settings.createdAt,
      JSON.stringify(settings.fsrs ? { ...conf, fsrs: true } : conf),
      JSON.stringify(legacy.models),
      JSON.stringify(legacy.decks),
      JSON.stringify(legacy.dconf),
    ],
  ]
}

/**
 * An `.apkg` of `data` in the Legacy 2 layout (schema 11, uncompressed): what Anki 2.1 exported,
 * which every Anki since imports, and which needs no zstd to write.
 */
export async function writeAnkiPackage(
  data: AnkiExport,
  createSqlite: CreateSqlite,
): Promise<Uint8Array> {
  const db = await createSqlite()
  let database: Uint8Array
  try {
    for (const sql of [COL_TABLE, ...SHARED_TABLES]) await db.exec(sql)
    for (const [sql, params] of [legacyColStatement(data), ...contentStatements(data)])
      await db.run(sql, params)
    database = await db.bytes()
  } finally {
    await db.close()
  }
  const files: Record<string, Uint8Array> = {
    meta: proto([[1, 2]]),
    'collection.anki21': database,
    'collection.anki2': strToU8('placeholder: please update Anki'),
    media: strToU8(JSON.stringify(Object.fromEntries(data.media.map(({ name }, i) => [i, name])))),
  }
  data.media.forEach(({ data: bytes }, index) => {
    files[String(index)] = bytes
  })
  return zipSync(files)
}
