import { createUuidV7Ids, mediaNamesIn, type NoteTypeRow } from '@keiko/core'
import { expect, test } from 'vitest'
import { createTestApp } from '../src/testing/index.ts'

interface File {
  name: string
  hash: string
  size: number
  sourceName?: string
}

const LONG = `${'l'.repeat(196)}.png`
const WRITTEN: Record<string, string[]> = {
  'a.png': ['![](a.png)', '<img src="a.png">'],
  '\u00e9.png': ['![](\u00e9.png)', '![](e\u0301.png)', '![](%C3%A9.png)'],
  'AT&T.png': ['<img src="AT&amp;T.png">', '![](AT&T.png)'],
  '_font.png': ['![](_font.png)'],
  'b.mp3': ['[sound:b.mp3]'],
  [LONG]: [`![](${LONG})`],
  'type.svg': ['<img src="type.svg">'],
}
const NAMES = Object.keys(WRITTEN)
const OF_TEMPLATE = 'type.svg'
const OF_NOTES = NAMES.filter((name) => name !== OF_TEMPLATE)
const composed = (name: string) => name.normalize('NFC')
const markerOf = (text: string) => /w\d+/.exec(text)?.[0]

function randomly(seed: number) {
  let state = seed * 7919
  const below = (n: number) => {
    state = (state * 1103515245 + 12345) & 0x7fffffff
    return (state >> 8) % n
  }
  return { below, pick: <T>(from: readonly T[]) => from[below(from.length)]! }
}

async function accepted(seed: number): Promise<{ wrong: string[]; images: number }> {
  const { below, pick } = randomly(seed)
  const { bus, store, files: uploads } = createTestApp({ ids: createUuidV7Ids() })
  for (const hash of ['e', 'f']) uploads.upload(hash.repeat(64))
  const media = async () =>
    new Map((await store.all('media')).flatMap((m) => (m.deleted ? [] : [[m.name, m.blobId]])))
  const own = (hash: string, name: string) =>
    bus.execute('media.add', { name, blobId: hash.repeat(64), size: 1 })
  const wrong: string[] = []
  const expected = new Map<string, (string | undefined)[]>()
  let marks = 0

  if (below(2)) await own('e', 'a.png')
  const { noteTypeId } = await bus.execute('noteType.create', {
    name: 'Place',
    fields: [{ name: 'Front' }, { name: 'Back' }],
    templates: [{ name: 'Card', front: '{{Front}}', back: '{{Back}}' }],
  })
  const { deckId } = await bus.execute('deck.create', { name: 'D', color: 'green' })
  const kept = await bus.execute('note.create', {
    deckId,
    noteTypeId,
    fields: { Front: 'old ![](a.png)', Back: 'x' },
    tags: [],
  })
  let proposalId: string | undefined
  const noteIds = [kept.noteId]
  const items = async () =>
    proposalId ? (await bus.query('proposal.get', { proposalId })).items : []
  const sentBefore = async (name: string) => {
    const all = (await items()).flatMap((i) => (i.params as { files?: File[] }).files ?? [])
    return all.findLast((file) => (file.sourceName ?? file.name) === name)?.hash
  }
  const sourceOf = async (name: string) => {
    const all = (await items()).flatMap((i) => (i.params as { files?: File[] }).files ?? [])
    const file = all.find((one) => one.name === name)
    const row = (await store.all('media')).find((one) => one.name === name && !one.deleted)
    return { hash: file?.hash ?? row?.blobId, source: file?.sourceName ?? row?.sourceName }
  }
  const shownAs = async (name: string, shown: readonly (readonly string[])[]) => {
    for (const texts of shown) {
      const names = texts.flatMap((text) => [...mediaNamesIn(text)].map(composed))
      const known: Awaited<ReturnType<typeof sourceOf>>[] = []
      for (const one of names) known.push(await sourceOf(one))
      const found =
        known.find(({ hash }, i) => hash && names[i] === name) ??
        known.find(({ hash, source }) => hash && source === name)
      if (found) return found.hash
    }
    return undefined
  }
  const write = async (
    files: readonly File[],
    shown: readonly (readonly string[])[] = [],
    from: readonly string[] = NAMES,
  ) => {
    const mark = `w${++marks}`
    const names = Array.from({ length: 1 + below(2) }, () => pick(from))
    const library = await media()
    const blobs: (string | undefined)[] = []
    for (const name of names) {
      const now = files.find((file) => file.name === name)?.hash
      const before = (await shownAs(name, shown)) ?? (await sentBefore(name))
      blobs.push(now ?? before ?? library.get(name))
    }
    expected.set(mark, blobs)
    return {
      text: `${mark} ${names.map((name) => pick(WRITTEN[name]!)).join(' ')}`,
      missing: names.filter((_, i) => !blobs[i]),
    }
  }
  const send = (from = OF_NOTES) =>
    from
      .filter(() => below(3) === 0)
      .map((name) => ({
        name,
        hash: pick(['a', 'b', 'c']).repeat(64),
        size: 1,
      }))
  const call = async (id: string, params: object, files: readonly File[]) => {
    const outcome = await bus.call('mcp', id as never, params as never, {
      files,
      ...(proposalId ? { proposalId } : {}),
    })
    const { proposalId: made, result } = outcome as unknown as {
      proposalId: string
      result: { noteIds?: string[]; missingImages?: string[] }
    }
    proposalId = made
    return result
  }
  const shownBy = async (noteId: string) => {
    const impact = proposalId ? await bus.query('proposal.impact.get', { proposalId }) : null
    const change = impact?.proposal.items
      .flatMap((item) => (item.status === 'accepted' ? item.preview : []))
      .findLast((row) => row.table === 'notes' && row.id === noteId)
    const row = (change?.after ?? (await store.get('notes', noteId))) as {
      fields: Record<string, string>
    } | null
    return Object.values(row?.fields ?? {})
  }

  const templatesNow = async () => {
    const impact = proposalId ? await bus.query('proposal.impact.get', { proposalId }) : null
    const change = impact?.proposal.items
      .flatMap((item) => (item.status === 'accepted' ? item.preview : []))
      .findLast((row) => row.table === 'noteTypes' && row.id === noteTypeId)
    const row = (change?.after ?? (await store.get('noteTypes', noteTypeId))) as NoteTypeRow
    return row.templates.map((template) => template.back)
  }
  const tellsMissing = (
    names: readonly string[],
    result: { missingImages?: string[] } | undefined,
  ) => {
    const missing = [...new Set(names)].toSorted().join()
    const told = (result?.missingImages ?? []).toSorted().join()
    if (missing !== told) wrong.push(`${seed}: told [${told}], missing [${missing}]`)
  }

  const steps = [
    async () => {
      const files = send()
      const [front, back] = [await write(files), await write(files)]
      const fields = { Front: front.text, Back: back.text }
      const result = await call(
        'note.batch.write',
        { deckId, noteTypeId, notes: [{ fields }] },
        files,
      )
      noteIds.push(result.noteIds![0]!)
      tellsMissing([...front.missing, ...back.missing], result)
    },
    async () => {
      const noteId = pick(noteIds)
      const files = send()
      const [front = '', back = ''] = await shownBy(noteId)
      const field = pick(['Front', 'Back'])
      const { text, missing } = await write(files, [
        [field === 'Front' ? front : back],
        [front, back],
      ])
      const alone = below(3) === 0 && files.length === 0
      const change = { noteId, fields: { [field]: text } }
      const result = alone
        ? await call('note.update', change, [])
        : await call('note.batch.write', { notes: [change] }, files)
      tellsMissing(missing, result)
    },
    async () => {
      const { text, missing } = await write([])
      const fields = { Front: text, Back: 'A' }
      const result = await call('note.create', { deckId, noteTypeId, fields, tags: [] }, [])
      tellsMissing(missing, result)
    },
    async () => {
      const files = send([OF_TEMPLATE])
      const { text, missing } = await write(files, [await templatesNow()], [OF_TEMPLATE])
      const name = `Card ${marks}`
      const template = { noteTypeId, name, front: '{{Front}}', back: `{{Back}} ${text}` }
      tellsMissing(missing, await call('noteType.template.add', template, files))
    },
    async () => {
      const files = send([OF_TEMPLATE])
      const now = await templatesNow()
      const { text } = await write(files, [now.slice(0, 1), now], [OF_TEMPLATE])
      const templates = [{ template: 'Card', back: `{{Back}} ${text}` }]
      await call('noteType.update', { noteTypeId, templates }, files)
    },
    async () => {
      const item = pick(await items())
      if (!item) return
      const command = item.status === 'accepted' ? 'proposal.item.reject' : 'proposal.item.accept'
      await bus.execute(command, { proposalId: proposalId!, itemId: item.itemId })
    },
    async () => {
      const item = pick(await items())
      if (!item) return
      const { itemId } = item
      await bus.call('mcp', 'proposal.item.withdraw', { proposalId: proposalId!, itemId })
    },
    async () => {
      const notes = (await items()).filter((item) => item.commandId.startsWith('note.'))
      if (notes.length === 0) return
      const fieldsOf = (item: (typeof notes)[0]) =>
        (item.params as unknown as { fields: Record<string, string> }).fields
      const [from, to] = [pick(notes), pick(notes)]
      const key = pick(Object.keys(fieldsOf(to)))
      await bus.execute('proposal.item.update', {
        proposalId: proposalId!,
        itemId: to.itemId,
        patch: { fields: { ...fieldsOf(to), [key]: pick(Object.values(fieldsOf(from))) } },
      })
    },
    () => own('f', pick(NAMES)),
  ]
  await steps[0]!()
  for (let i = 0; i < 7; i++) {
    try {
      await pick(steps)()
    } catch (error) {
      if (!['failed', 'notFound'].includes((error as { code?: string }).code ?? '')) throw error
    }
  }

  const library = await media()
  const impact = await bus.query('proposal.impact.get', { proposalId: proposalId! })
  if (impact.proposal.status !== 'pending') return { wrong, images: 0 }
  const reviewed = new Map(
    impact.items.flatMap((item) =>
      item.status === 'accepted' && item.note ? Object.entries(item.note.files) : [],
    ),
  )
  let images = 0
  for (const round of ['accepted', 'accepted again']) {
    await bus.execute('proposal.apply', { proposalId: proposalId! })
    const after = await media()
    for (const [name, blob] of library)
      if (after.get(name) !== blob) wrong.push(`${seed} ${round}: replaced ${name}`)
    const type = (await store.get('noteTypes', noteTypeId)) as NoteTypeRow
    const notes = (await store.all('notes')).filter((note) => !note.deleted)
    const texts = [
      ...notes.flatMap((note) => Object.values(note.fields)),
      ...type.templates.map((template) => template.back),
    ]
    for (const text of texts) {
      const blobs = expected.get(markerOf(text) ?? '')
      if (!blobs) continue
      const shown = [...text.matchAll(/!\[\]\([^)]+\)|<img[^>]+>|\[sound:[^\]]+\]/g)].map(
        ([one]) => [...mediaNamesIn(one)][0]!,
      )
      for (const [i, name] of shown.entries()) {
        images++
        const got = after.get(name) ?? after.get(composed(name))
        const late = blobs[i] === undefined && got === library.get(composed(name))
        const filled = blobs[i] === undefined && name.startsWith('type-')
        if (got !== blobs[i] && !late && !filled)
          wrong.push(`${seed} ${round}: ${name.slice(-20)} is ${got?.[0]}, not ${blobs[i]?.[0]}`)
        if (reviewed.has(name) && reviewed.get(name) !== got)
          wrong.push(`${seed} ${round}: the review showed another ${name}`)
      }
    }
    if (round === 'accepted') await bus.execute('app.undo')
  }
  return { wrong, images }
}

test('every image an agent sends is the one its notes and templates show once accepted', async () => {
  const wrong: string[] = []
  let images = 0
  for (let seed = 1; seed <= 150; seed++) {
    const run = await accepted(seed)
    wrong.push(...run.wrong)
    images += run.images
  }
  expect(wrong).toEqual([])
  expect(images).toBeGreaterThan(500)
}, 30_000)

const LOGO = 'logo.svg'
const TAG = `<img src="${LOGO}">`

async function templatesAccepted(seed: number): Promise<{ wrong: string[]; images: number }> {
  const { below, pick } = randomly(seed)
  const { bus, store, files: uploads } = createTestApp({ ids: createUuidV7Ids() })
  uploads.upload('e'.repeat(64))
  const { deckId } = await bus.execute('deck.create', { name: 'D', color: 'green' })
  const { noteTypeId } = await bus.execute('noteType.create', {
    name: 'Place',
    fields: [{ name: 'Name' }],
    templates: [{ name: 'Card 0', front: `${TAG}{{Name}}`, back: 'of:{{Name}}' }],
  })
  await bus.execute('note.create', { deckId, noteTypeId, fields: { Name: 'First' }, tags: [] })
  const mine = below(2) ? 'e' : undefined
  if (mine) await bus.execute('media.add', { name: LOGO, blobId: mine.repeat(64), size: 1 })
  const names = ['Card 0']
  const effects = new Map<string, { hashes: Record<string, string>; replaces: boolean }>()
  const log: string[] = []
  const wrong: string[] = []
  let base: Record<string, string> = mine ? { 'Card 0': mine.repeat(64) } : {}
  let proposalId: string | undefined
  const items = async () =>
    proposalId ? (await bus.query('proposal.get', { proposalId })).items : []
  const sent: string[] = []
  const shownNow = async (only = '') => {
    const shown = { ...base }
    for (const { itemId, status, commandId } of await items())
      if (status === 'accepted' && commandId.includes(only))
        for (const [name, hash] of Object.entries(effects.get(itemId)?.hashes ?? {}))
          if (effects.get(itemId)!.replaces || !shown[name]) shown[name] = hash
    return shown
  }
  const propose = async (
    id: string,
    params: object,
    files: readonly File[],
    touched: readonly string[],
    replaces = true,
  ) => {
    const now = await shownNow()
    const file = files[0]?.hash
    const seen = names.map((name) => now[name]).filter(Boolean)
    const own = mine?.repeat(64)
    const elsewhere = seen.find((hash) => hash === own) ?? seen[0] ?? sent.at(-1) ?? own
    const effect: Record<string, string> = {}
    for (const name of new Set([...names, ...touched])) {
      const filled = !now[name] && id !== 'noteType.template.add' ? file : undefined
      const hash = touched.includes(name) ? (file ?? now[name] ?? elsewhere) : filled
      if (hash) effect[name] = hash
    }
    const before = new Set((await items()).map((item) => item.itemId))
    const outcome = (await bus.call('mcp', id as never, params as never, {
      files,
      ...(proposalId ? { proposalId } : {}),
    })) as unknown as { proposalId: string; itemId: string }
    proposalId = outcome.proposalId
    if (file) sent.push(file)
    const made = (await items()).filter((item) => !before.has(item.itemId))
    const certain = await shownNow('template.add')
    const needed = Object.entries(effect).some(([name, hash]) => certain[name] !== hash)
    if (needed && !made.some((item) => item.commandId.startsWith('noteType.')))
      wrong.push(`${seed}: ${id} leaves the templates as they are (${log.join('; ')})`)
    for (const { itemId, commandId } of await items())
      if (!before.has(itemId) && commandId.startsWith('noteType.'))
        effects.set(itemId, { hashes: effect, replaces })
    log.push(`${id} ${files[0]?.hash[0] ?? '-'} ${touched.join()}`)
  }
  const logo = (): File[] => [{ name: LOGO, hash: pick(['a', 'b']).repeat(64), size: 1 }]
  const some = () => (below(2) ? logo() : [])
  const steps = [
    async () => {
      const name = `Card ${names.length}`
      const template = { noteTypeId, name, front: `${TAG}{{Name}}`, back: `${name} of:{{Name}}` }
      await propose('noteType.template.add', template, some(), [name])
      names.push(name)
    },
    async () => propose('noteType.update', { noteTypeId }, logo(), names),
    async () => {
      const template = pick(names)
      const files = some()
      const find = pick([TAG, 'of:{{Name}}'])
      const edits = [{ template, find, replace: `<b>${log.length}</b>${find}` }]
      const front = `${TAG}${log.length}{{Name}}`
      const whole = below(2) === 0
      const change = whole ? { templates: [{ template, front }] } : { edits }
      const replaces = whole || files.length > 0
      await propose('noteType.update', { noteTypeId, ...change }, files, [template], replaces)
    },
    async () => {
      const notes = [{ fields: { Name: `n${log.length}` } }]
      await propose('note.batch.write', { deckId, noteTypeId, notes }, logo(), names)
    },
    async () => {
      const all = (await items()).filter((item) => item.commandId === 'noteType.update')
      if (all.length === 0) return
      const { itemId, status } = pick(all)
      const command = status === 'accepted' ? 'proposal.item.reject' : 'proposal.item.accept'
      await bus.execute(command, { proposalId: proposalId!, itemId })
      log.push(`${status} was ${(await items()).findIndex((item) => item.itemId === itemId)}`)
    },
  ]
  const allApply = async () => {
    if (!proposalId) return false
    const { items: reviewed } = await bus.query('proposal.impact.get', { proposalId })
    return !reviewed.some((item) => item.status === 'accepted' && item.error)
  }
  steps.push(async () => {
    if (!proposalId || !(await allApply())) return
    const shown = await shownNow()
    await bus.execute('proposal.apply', { proposalId })
    base = shown
    proposalId = undefined
    sent.length = 0
    log.push('all accepted')
  })
  for (let i = 0; i < 7; i++) {
    try {
      await pick(steps)()
    } catch (error) {
      if (!(error as Error).message.includes('name the one you mean')) throw error
    }
  }
  if (!proposalId || !(await allApply())) return { wrong, images: 0 }
  const expected = await shownNow()
  const { cards } = await bus.query('card.preview.get', { proposalId })
  const review = cards
    .filter(({ face }) => face.noteType.id === noteTypeId)
    .flatMap(({ face }) => face.noteType.templates)
  await bus.execute('proposal.apply', { proposalId })
  const media = new Map((await store.all('media')).map((row) => [row.name, row.blobId]))
  const { templates } = (await store.get('noteTypes', noteTypeId))!
  for (const { name, front } of templates) {
    const shown = media.get([...mediaNamesIn(front)][0]!)
    if (shown !== expected[name])
      wrong.push(
        `${seed}: ${name} is ${shown?.[0]}, not ${expected[name]?.[0]} (${log.join('; ')})`,
      )
  }
  for (const { id, front } of review) {
    const accepted = templates.find((template) => template.id === id)?.front
    if (front !== accepted) wrong.push(`${seed}: the review shows ${front}, not ${accepted}`)
  }
  return { wrong, images: review.length }
}

test('a card template shows the last image accepted for it, whichever changes are left out', async () => {
  const wrong: string[] = []
  let images = 0
  for (let seed = 1; seed <= 150; seed++) {
    const run = await templatesAccepted(seed)
    wrong.push(...run.wrong)
    images += run.images
  }
  expect(wrong).toEqual([])
  expect(images).toBeGreaterThan(150)
}, 30_000)
