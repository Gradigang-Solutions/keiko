import type {
  AnkiBatch,
  AnkiCard,
  AnkiDeck,
  AnkiNote,
  AnkiNoteType,
  AnkiPreset,
  AnkiReview,
  AnkiReviewKind,
  AnkiSettings,
} from './model.ts'
import { ProtoMessage } from './protobuf.ts'
import type { Row, SqlValue, SqliteDatabase } from './source.ts'
import { cleanText, parseJson, textOf } from './text.ts'

/** Schema 11 (legacy: note types, decks and presets as JSON in `col`) or 18 (own tables, protobuf). */
export interface AnkiCollection {
  settings: AnkiSettings
  noteTypes: AnkiNoteType[]
  decks: AnkiDeck[]
  presets: AnkiPreset[]
  /** Of what batches return: Anki keeps deleted cards' log, and a broken collection has orphan cards. */
  counts(): Promise<{ notes: number; cards: number; reviews: number }>
  /** A filtered deck's cards count for the deck they came from. */
  deckCardCounts(): Promise<Map<number, number>>
  /** `after` null: from the first. */
  batch(after: number | null, limit: number): Promise<AnkiBatch>
}

const num = (value: SqlValue | undefined) =>
  typeof value === 'bigint' ? Number(value) : typeof value === 'number' ? value : 0
const str = (value: SqlValue | undefined) =>
  typeof value === 'string' ? cleanText(value) : value instanceof Uint8Array ? textOf(value) : ''
const blob = (value: SqlValue | undefined) =>
  value instanceof Uint8Array ? value : new Uint8Array()

const reviewKinds: readonly AnkiReviewKind[] = [
  'learning',
  'review',
  'relearning',
  'filtered',
  'manual',
  'rescheduled',
]

export async function readCollection(db: SqliteDatabase): Promise<AnkiCollection> {
  const [col] = await db.all('SELECT ver, crt, conf, models, decks, dconf FROM col')
  if (!col) throw new Error('Not an Anki collection: no col row')
  const latest = num(col['ver']) >= 15
  const config = latest ? await configOf(db) : parseObject(str(col['conf']))
  const settings: AnkiSettings = {
    fsrs: config['fsrs'] === true,
    rolloverHour: typeof config['rollover'] === 'number' ? config['rollover'] : 4,
    createdAt: num(col['crt']),
    schedulerVersion: typeof config['schedVer'] === 'number' ? config['schedVer'] : 1,
  }
  return {
    settings,
    ...(latest ? await readLatestSetup(db) : readLegacySetup(col)),
    async counts() {
      const [row] = await db.all(
        'SELECT (SELECT count(*) FROM notes) AS notes, ' +
          '(SELECT count(*) FROM cards c JOIN notes n ON n.id = c.nid) AS cards, ' +
          '(SELECT count(*) FROM revlog r JOIN cards c ON c.id = r.cid ' +
          'JOIN notes n ON n.id = c.nid) AS reviews',
      )
      return {
        notes: num(row?.['notes']),
        cards: num(row?.['cards']),
        reviews: num(row?.['reviews']),
      }
    },
    async deckCardCounts() {
      const rows = await db.all(
        'SELECT CASE WHEN c.odid != 0 THEN c.odid ELSE c.did END AS deck, count(*) AS cards ' +
          'FROM cards c JOIN notes n ON n.id = c.nid GROUP BY deck',
      )
      return new Map(rows.map((row) => [num(row['deck']), num(row['cards'])]))
    },
    batch: (after, limit) => readBatch(db, after, limit),
  }
}

/** Schema 18 keeps settings as JSON values in a `config` table. */
async function configOf(db: SqliteDatabase): Promise<Record<string, unknown>> {
  const config: Record<string, unknown> = {}
  for (const row of await db.all('SELECT KEY AS key, val FROM config')) {
    try {
      config[str(row['key'])] = parseJson(str(row['val']))
    } catch {
      // A value that isn't JSON isn't one the reader needs.
    }
  }
  return config
}

function parseObject(text: string): Record<string, unknown> {
  const value: unknown = text ? parseJson(text) : {}
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
}

type Json = Record<string, unknown>
function jsonNum(value: unknown, fallback = 0): number {
  if (typeof value === 'number') return value
  if (typeof value !== 'string' || value.trim() === '') return fallback
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}
const jsonStr = (value: unknown) => (typeof value === 'string' ? value : '')
const jsonArr = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
const jsonObj = (value: unknown): Json =>
  value && typeof value === 'object' ? (value as Json) : {}
const numbers = (value: unknown) => jsonArr(value).filter((v): v is number => typeof v === 'number')

function readLegacySetup(col: Row) {
  const noteTypes = Object.entries(parseObject(str(col['models']))).map(
    ([key, value]): AnkiNoteType => {
      const model = jsonObj(value)
      return {
        id: jsonNum(model['id'], jsonNum(key)),
        name: jsonStr(model['name']),
        kind: model['type'] === 1 ? 'cloze' : 'normal',
        css: jsonStr(model['css']),
        sortField: jsonNum(model['sortf']),
        modified: jsonNum(model['mod']),
        fields: jsonArr(model['flds'])
          .map(jsonObj)
          .map((field) => ({
            ord: jsonNum(field['ord']),
            name: jsonStr(field['name']),
            description: jsonStr(field['description']),
            plainText: field['plainText'] === true,
          })),
        templates: jsonArr(model['tmpls'])
          .map(jsonObj)
          .map((template) => ({
            ord: jsonNum(template['ord']),
            name: jsonStr(template['name']),
            front: jsonStr(template['qfmt']),
            back: jsonStr(template['afmt']),
          })),
      }
    },
  )
  const decks = Object.entries(parseObject(str(col['decks']))).map(([key, value]): AnkiDeck => {
    const deck = jsonObj(value)
    const filtered = deck['dyn'] === 1 || deck['dyn'] === true
    return {
      id: jsonNum(deck['id'], jsonNum(key)),
      path: jsonStr(deck['name']).split('::'),
      description: jsonStr(deck['desc']),
      filtered,
      reschedule: filtered ? deck['resched'] !== false : true,
      presetId: filtered ? null : jsonNum(deck['conf'], 1),
      newLimit: typeof deck['newLimit'] === 'number' ? deck['newLimit'] : null,
      reviewLimit: typeof deck['reviewLimit'] === 'number' ? deck['reviewLimit'] : null,
    }
  })
  const presets = Object.entries(parseObject(str(col['dconf']))).map(([key, value]): AnkiPreset => {
    const conf = jsonObj(value)
    const fresh = jsonObj(conf['new'])
    const lapse = jsonObj(conf['lapse'])
    const rev = jsonObj(conf['rev'])
    const ints = numbers(fresh['ints'])
    const params = [conf['fsrsParams6'], conf['fsrsParams5'], conf['fsrsWeights']]
      .map(numbers)
      .find((list) => list.length > 0)
    return {
      id: jsonNum(conf['id'], jsonNum(key)),
      name: jsonStr(conf['name']),
      learnSteps: numbers(fresh['delays']),
      relearnSteps: numbers(lapse['delays']),
      newPerDay: jsonNum(fresh['perDay'], 20),
      reviewsPerDay: jsonNum(rev['perDay'], 200),
      maxInterval: jsonNum(rev['maxIvl'], 36500),
      desiredRetention: jsonNum(conf['desiredRetention'], 0.9),
      fsrsParams: params ?? [],
      initialEase: jsonNum(fresh['initialFactor'], 2500) / 1000,
      easyMultiplier: jsonNum(rev['ease4'], 1.3),
      hardMultiplier: jsonNum(rev['hardFactor'], 1.2),
      lapseMultiplier: jsonNum(lapse['mult'], 0),
      intervalMultiplier: jsonNum(rev['ivlFct'], 1),
      minimumLapseInterval: jsonNum(lapse['minInt'], 1),
      graduatingGood: ints[0] ?? 1,
      graduatingEasy: ints[1] ?? 4,
      buryNew: fresh['bury'] === true,
      buryReviews: rev['bury'] === true,
      buryInterdayLearning: conf['buryInterdayLearning'] === true,
      // Legacy: 0 random, 1 in order added.
      newCardOrder: fresh['order'] === 0 ? 'random' : 'due',
    }
  })
  return { noteTypes, decks, presets }
}

async function readLatestSetup(db: SqliteDatabase) {
  const fields = await db.all('SELECT ntid, ord, name, config FROM fields ORDER BY ntid, ord')
  const templates = await db.all('SELECT ntid, ord, name, config FROM templates ORDER BY ntid, ord')
  const noteTypes = (await db.all('SELECT id, name, mtime_secs, config FROM notetypes')).map(
    (row): AnkiNoteType => {
      const id = num(row['id'])
      // Notetype.Config: kind 1, sort_field_idx 2, css 3.
      const config = new ProtoMessage(blob(row['config']))
      return {
        id,
        name: str(row['name']),
        kind: config.int(1) === 1 ? 'cloze' : 'normal',
        css: config.string(3),
        sortField: config.int(2),
        modified: num(row['mtime_secs']),
        fields: fields
          .filter((field) => num(field['ntid']) === id)
          .map((field) => {
            // Notetype.Field.Config: description 5, plain_text 6.
            const fieldConfig = new ProtoMessage(blob(field['config']))
            return {
              ord: num(field['ord']),
              name: str(field['name']),
              description: fieldConfig.string(5),
              plainText: fieldConfig.bool(6),
            }
          }),
        templates: templates
          .filter((template) => num(template['ntid']) === id)
          .map((template) => {
            // Notetype.Template.Config: q_format 1, a_format 2.
            const templateConfig = new ProtoMessage(blob(template['config']))
            return {
              ord: num(template['ord']),
              name: str(template['name']),
              front: templateConfig.string(1),
              back: templateConfig.string(2),
            }
          }),
      }
    },
  )
  const decks = (await db.all('SELECT id, name, kind FROM decks')).map((row): AnkiDeck => {
    // Deck.KindContainer: normal 1 (config_id 1, description 4, review_limit 6, new_limit 7),
    // filtered 2 (reschedule 1).
    const kind = new ProtoMessage(blob(row['kind']))
    const normal = kind.message(1)
    const filtered = kind.message(2)
    return {
      id: num(row['id']),
      // Schema 18 separates names with U+001F.
      path: str(row['name']).split('\u001f'),
      description: normal?.string(4) ?? '',
      filtered: filtered !== null,
      reschedule: filtered ? filtered.bool(1) : true,
      presetId: normal ? normal.int(1) : null,
      newLimit: normal?.has(7) ? normal.int(7) : null,
      reviewLimit: normal?.has(6) ? normal.int(6) : null,
    }
  })
  const presets = (await db.all('SELECT id, name, config FROM deck_config')).map(
    (row): AnkiPreset => {
      // DeckConfig.Config field numbers.
      const config = new ProtoMessage(blob(row['config']))
      const params = [config.floats(6), config.floats(5), config.floats(3)].find(
        (list) => list.length > 0,
      )
      return {
        id: num(row['id']),
        name: str(row['name']),
        learnSteps: config.floats(1),
        relearnSteps: config.floats(2),
        newPerDay: config.int(9),
        reviewsPerDay: config.int(10),
        maxInterval: config.int(16),
        desiredRetention: config.float(37) || 0.9,
        fsrsParams: params ?? [],
        initialEase: config.float(11),
        easyMultiplier: config.float(12),
        hardMultiplier: config.float(13),
        lapseMultiplier: config.float(14),
        intervalMultiplier: config.float(15),
        minimumLapseInterval: config.int(17),
        graduatingGood: config.int(18),
        graduatingEasy: config.int(19),
        buryNew: config.bool(27),
        buryReviews: config.bool(28),
        buryInterdayLearning: config.bool(29),
        // NewCardInsertOrder: 0 due, 1 random.
        newCardOrder: config.int(20) === 1 ? 'random' : 'due',
      }
    },
  )
  return { noteTypes, decks, presets }
}

async function readBatch(
  db: SqliteDatabase,
  after: number | null,
  limit: number,
): Promise<AnkiBatch> {
  const noteRows = await db.all(
    'SELECT id, guid, mid, mod, tags, flds FROM notes WHERE id > ? ORDER BY id LIMIT ?',
    [after ?? Number.MIN_SAFE_INTEGER, limit],
  )
  const notes = noteRows.map((row): AnkiNote => ({
    id: num(row['id']),
    guid: str(row['guid']),
    noteTypeId: num(row['mid']),
    modified: num(row['mod']),
    fields: str(row['flds']).split('\u001f'),
    tags: str(row['tags'])
      .split(' ')
      .filter((tag) => tag !== ''),
  }))
  if (notes.length === 0) return { notes, cards: [], reviews: [] }
  // The notes are a contiguous id range: their cards and log come with two range reads.
  const range = [notes[0]!.id, notes.at(-1)!.id]
  const cards = (
    await db.all(
      'SELECT c.id, c.nid, c.did, c.ord, c.mod, c.type, c.queue, c.due, c.ivl, c.factor, c.reps, ' +
        'c.lapses, c.odue, c.odid, c.flags, c.data FROM cards c JOIN notes n ON n.id = c.nid ' +
        'WHERE c.nid BETWEEN ? AND ? ORDER BY c.nid, c.ord',
      range,
    )
  ).map(cardOf)
  const reviews = (
    await db.all(
      'SELECT r.id, r.cid, r.ease, r.ivl, r.lastIvl, r.factor, r.time, r.type FROM revlog r ' +
        'JOIN cards c ON c.id = r.cid JOIN notes n ON n.id = c.nid ' +
        'WHERE c.nid BETWEEN ? AND ? ORDER BY r.id',
      range,
    )
  ).map((row): AnkiReview => ({
    id: num(row['id']),
    cardId: num(row['cid']),
    button: num(row['ease']),
    interval: num(row['ivl']),
    lastInterval: num(row['lastIvl']),
    factor: num(row['factor']),
    durationMs: num(row['time']),
    kind: reviewKinds[num(row['type'])] ?? 'manual',
  }))
  return { notes, cards, reviews }
}

function cardOf(row: Row): AnkiCard {
  let data: Json = {}
  try {
    data = parseObject(str(row['data']))
  } catch {
    // Unreadable extra data: the card without it.
  }
  const stability = data['s']
  const difficulty = data['d']
  return {
    id: num(row['id']),
    noteId: num(row['nid']),
    deckId: num(row['did']),
    ord: num(row['ord']),
    type: num(row['type']),
    queue: num(row['queue']),
    due: num(row['due']),
    interval: num(row['ivl']),
    ease: num(row['factor']) / 1000,
    reps: num(row['reps']),
    lapses: num(row['lapses']),
    originalDue: num(row['odue']),
    originalDeckId: num(row['odid']),
    flag: num(row['flags']) & 0b111,
    modified: num(row['mod']),
    memory:
      typeof stability === 'number' && typeof difficulty === 'number'
        ? { stability, difficulty }
        : null,
    desiredRetention: typeof data['dr'] === 'number' ? data['dr'] : null,
    originalPosition: typeof data['pos'] === 'number' ? data['pos'] : null,
  }
}
