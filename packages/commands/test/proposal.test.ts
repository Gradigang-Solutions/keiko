import { createUuidV7Ids, formatHlc, queryTerm } from '@keiko/core'
import { describe, expect, test } from 'vitest'
import { mcpTools } from '../src/index.ts'
import { createTestApp } from '../src/testing/index.ts'
import { seed, seededApp } from './fixture.ts'

async function proposedCards() {
  const app = await seededApp()
  const card = (front: string) => ({
    deckId: app.ids.decks.chemistry,
    noteTypeId: 'basic',
    fields: { Front: front, Back: 'A' },
    tags: ['chemistry::bases'],
  })
  const first = await app.bus.call('ai', 'note.create', card('What is a base?'), {
    chatId: 'chat-1',
  })
  if (first.status !== 'proposed') throw new Error('expected a proposal')
  const second = await app.bus.call('ai', 'note.create', card('pH of a base?'), {
    proposalId: first.proposalId,
  })
  if (second.status !== 'proposed') throw new Error('expected a proposal')
  return { ...app, proposalId: first.proposalId, itemIds: [first.itemId, second.itemId] }
}

describe('proposal', () => {
  test('a change a newer version made says so, and nothing is applied', async () => {
    const { bus, store, proposalId } = await proposedCards()
    const proposal = (await store.get('proposals', proposalId))!
    const [first, second] = proposal.items
    const withItem = (change: object) =>
      store.transaction(
        (tx) => tx.put('proposals', { ...proposal, items: [first!, { ...second!, ...change }] }),
        { hlc: formatHlc({ ms: 9_000_000_000_000, counter: 0, node: 'newer' }) },
      )
    for (const change of [
      { params: { ...(second!.params as object), later: true } },
      { commandId: 'note.later' },
    ]) {
      await withItem(change)
      await expect(bus.execute('proposal.apply', { proposalId })).rejects.toMatchObject({
        code: 'newerVersion',
      })
    }
    expect(await bus.query('card.count', { query: '' })).toBe(5)
  })

  test('the AI calls regular commands, and its data changes become a proposal', async () => {
    const app = await seededApp()

    const outcome = await app.bus.call('ai', 'note.create', {
      deckId: app.ids.decks.chemistry,
      noteTypeId: 'basic',
      fields: { Front: 'What is a base?', Back: 'A proton acceptor' },
      tags: [],
    })

    expect(outcome).toMatchObject({ status: 'proposed' })
    expect(await app.bus.query('card.count', { query: '' })).toBe(5)
    const { proposalId } = outcome as { proposalId: string }
    expect(await app.bus.query('proposal.get', { proposalId })).toMatchObject({
      status: 'pending',
      source: { actor: 'ai' },
      items: [
        {
          commandId: 'note.create',
          status: 'accepted',
          preview: [
            { table: 'notes', before: null },
            { table: 'cards', before: null },
          ],
        },
      ],
    })
    expect(app.runs.at(-1)).toMatchObject({ commandId: 'note.create', actor: 'ai', status: 'ok' })
  })

  test('the AI’s flags and pins are proposals too, and it can’t review proposals', async () => {
    const { bus, ids, proposalId, itemIds } = await proposedCards()

    expect(
      await bus.call('ai', 'card.flag', { cardIds: [ids.cards.krebs], flag: 'red' }),
    ).toMatchObject({
      status: 'proposed',
    })
    expect(await bus.call('ai', 'topic.pin', { topicId: ids.topics.acids })).toMatchObject({
      status: 'proposed',
    })
    await expect(
      bus.call('ai', 'proposal.item.reject', { proposalId, itemId: itemIds[0]! }),
    ).rejects.toMatchObject({ code: 'forbidden' })
    expect(await bus.query('card.count', { query: 'is:flagged' })).toBe(0)
  })

  test('a setting is proposed with the turn’s other changes', async () => {
    const { bus, proposalId } = await proposedCards()

    expect(
      await bus.call('ai', 'settings.review.showIntervals.set', { value: false }, { proposalId }),
    ).toMatchObject({ status: 'proposed', proposalId })
    expect((await bus.query('proposal.get', { proposalId })).items).toHaveLength(3)
    expect((await bus.query('settings.get', {}))['review.showIntervals']).toBe(true)
  })

  test('bus.call refuses hidden commands and changes that would fail, without proposing them', async () => {
    const { bus, ids } = await seededApp()

    await expect(
      bus.call('ai', 'card.delete', { cardIds: [ids.cards.krebs] }),
    ).rejects.toMatchObject({
      code: 'forbidden',
    })
    await expect(
      bus.call('ai', 'note.create', {
        deckId: 'nope',
        noteTypeId: 'basic',
        fields: { Front: 'Q', Back: 'A' },
        tags: [],
      }),
    ).rejects.toMatchObject({ code: 'notFound' })
    expect(await bus.query('proposal.list', {})).toEqual([])
  })

  test('a retried call with the same request id proposes the change once', async () => {
    const { bus, ids } = await seededApp()
    const params = { cardIds: [ids.cards.krebs], flag: 'red' }

    const first = await bus.call('ai', 'card.flag', params, { requestId: 'req-1' })
    const retry = await bus.call('ai', 'card.flag', params, { requestId: 'req-1' })

    expect(retry).toEqual(first)
    const { proposalId } = first as { proposalId: string }
    expect((await bus.query('proposal.get', { proposalId })).items).toHaveLength(1)
  })

  test('a retried create names the note it proposed', async () => {
    const app = createTestApp({ ids: createUuidV7Ids() })
    await seed(app)
    const tools = mcpTools()
    const run = async (name: string, input: Record<string, unknown>) => {
      const { content, error } = await tools.run(app.bus, name, input)
      expect(error ? content : null).toBeNull()
      return content
    }
    const deckId = '0193a4b0-0000-7000-8000-000000000001'
    const deck = await run('deck_create', { name: 'Europe', color: 'green', deckId })
    const proposalId = /proposal (\S+),/.exec(deck)![1]!
    const note = {
      deckId,
      noteTypeId: 'basic',
      fields: { Front: 'What is the capital of France?', Back: 'Paris' },
      tags: [],
      retryId: 'a',
    }
    const noteIdIn = (content: string) => /"noteId":"([^"]+)"/.exec(content)?.[1]

    const first = noteIdIn(await run('note_create', { ...note, proposalId }))
    expect(first).toBeDefined()
    expect(noteIdIn(await run('note_create', note))).toBe(first)
    expect(noteIdIn(await run('note_create', { ...note, proposalId }))).toBe(first)
    const { items } = (await app.bus.query('proposal.get', { proposalId }))!
    expect(items).toHaveLength(2)
    expect(items[1]!.params).toMatchObject({ noteId: first })

    const twin = { ...note, proposalId, retryId: 'b' }
    const [one, other] = await Promise.all([run('note_create', twin), run('note_create', twin)])
    expect(noteIdIn(one)).toBe(noteIdIn(other))
    expect((await app.bus.query('proposal.get', { proposalId }))!.items).toHaveLength(3)

    await app.bus.execute('proposal.item.reject', { proposalId, itemId: items[0]!.itemId })
    expect(noteIdIn(await run('note_create', { ...note, proposalId }))).toBe(first)
  })

  test('a retried create names its note when an earlier change no longer applies', async () => {
    const { bus, ids } = await seededApp()
    const edit = { noteId: ids.notes.krebs, fields: { Back: '3 NADH' } }
    const edited = await mcpTools().run(bus, 'note_update', edit)
    const create = {
      proposalId: /proposal (\S+),/.exec(edited.content)![1]!,
      deckId: ids.decks.chemistry,
      noteTypeId: 'basic',
      fields: { Front: 'What is the symbol of iron?', Back: 'Fe' },
      tags: [],
      retryId: 'a',
    }
    const first = await mcpTools().run(bus, 'note_create', create)
    expect(first.content).toContain('It returns')
    await bus.execute('card.delete', { cardIds: [ids.cards.krebs] }, { confirmed: true })

    expect((await mcpTools().run(bus, 'note_create', create)).content).toContain('It returns')
  })

  test('a retried bulk change reports what it holds, not what its query finds now', async () => {
    const { bus, ids } = await seededApp()
    const flag = { query: 'tag:biology::cell', flag: 'red', retryId: 'a' }
    const first = await mcpTools().run(bus, 'card_flag', flag)
    expect(first.content).toContain('matched 2 cards')
    await bus.execute('note.create', {
      deckId: ids.decks.molecular,
      noteTypeId: 'basic',
      fields: { Front: 'What does a ribosome make?', Back: 'Proteins' },
      tags: ['biology::cell'],
    })

    const again = await mcpTools().run(bus, 'card_flag', flag)

    expect(again.content).toContain('It holds 2 cards.')
    expect(again.content).not.toContain('matched')
  })

  test('a request id reused once its proposal is closed proposes a new change', async () => {
    const { bus, ids } = await seededApp()
    const params = { cardIds: [ids.cards.krebs], flag: 'red' }
    const first = (await bus.call('ai', 'card.flag', params, { requestId: 'req-1' })) as {
      proposalId: string
    }
    await bus.execute('proposal.apply', { proposalId: first.proposalId })

    const again = (await bus.call('ai', 'card.flag', params, { requestId: 'req-1' })) as {
      proposalId: string
    }
    expect(again.proposalId).not.toBe(first.proposalId)
  })

  test('proposal.item.reject excludes a change', async () => {
    const { bus, proposalId, itemIds } = await proposedCards()

    await bus.execute('proposal.item.reject', { proposalId, itemId: itemIds[0]! })

    expect((await bus.query('proposal.get', { proposalId })).items.map((i) => i.status)).toEqual([
      'rejected',
      'accepted',
    ])
  })

  test('proposal.item.accept includes an excluded change again', async () => {
    const { bus, proposalId, itemIds } = await proposedCards()
    await bus.execute('proposal.item.reject', { proposalId, itemId: itemIds[0]! })

    await bus.execute('proposal.item.accept', { proposalId, itemId: itemIds[0]! })

    expect((await bus.query('proposal.get', { proposalId })).items[0]).toMatchObject({
      status: 'accepted',
    })
  })

  test('proposal.item.update edits a change but keeps it valid', async () => {
    const { bus, proposalId, itemIds } = await proposedCards()

    await bus.execute('proposal.item.update', {
      proposalId,
      itemId: itemIds[1]!,
      patch: { fields: { Front: 'pH of a base?', Back: '> 7' } },
    })
    await expect(
      bus.execute('proposal.item.update', {
        proposalId,
        itemId: itemIds[1]!,
        patch: { tags: 'nonsense' },
      }),
    ).rejects.toMatchObject({ code: 'invalidParams' })

    expect((await bus.query('proposal.get', { proposalId })).items[1]).toMatchObject({
      params: { fields: { Front: 'pH of a base?', Back: '> 7' } },
      preview: [],
    })
  })

  test('an edited change is checked like a call: no unknown keys, no blobs never uploaded', async () => {
    const app = await proposedCards()
    app.files.upload('blob-krebs', ['Page one.'])
    const material = await app.bus.call(
      'ai',
      'topic.material.add',
      { topicId: app.ids.topics.krebs, kind: 'document', title: 'Notes', blobId: 'blob-krebs' },
      { proposalId: app.proposalId },
    )
    if (material.status !== 'proposed') throw new Error('expected a proposal')
    const edit = (itemId: string, patch: Record<string, string>) =>
      app.bus.execute('proposal.item.update', { proposalId: app.proposalId, itemId, patch })
    const items = async () =>
      (await app.bus.query('proposal.get', { proposalId: app.proposalId })).items
    const before = await items()

    await expect(edit(app.itemIds[0]!, { frnt: 'Typo' })).rejects.toMatchObject({
      code: 'invalidParams',
    })
    await expect(edit(material.itemId, { blobId: 'never-uploaded' })).rejects.toMatchObject({
      message: expect.stringContaining('never-uploaded'),
    })
    expect(await items()).toEqual(before)
  })

  test('proposal.apply runs the included changes as one undo step', async () => {
    const { bus, proposalId, itemIds } = await proposedCards()
    await bus.execute('proposal.item.reject', { proposalId, itemId: itemIds[0]! })

    expect(await bus.execute('proposal.apply', { proposalId })).toMatchObject({ applied: 1 })
    expect(await bus.query('card.count', { query: 'tag:chemistry::bases' })).toBe(1)
    expect(await bus.query('proposal.get', { proposalId })).toMatchObject({ status: 'applied' })

    await bus.execute('app.undo')
    expect(await bus.query('card.count', { query: 'tag:chemistry::bases' })).toBe(0)
    expect(await bus.query('proposal.get', { proposalId })).toMatchObject({ status: 'pending' })
  })

  test('proposal.apply is all or nothing', async () => {
    const { bus, ids, proposalId } = await proposedCards()
    await bus.execute(
      'deck.delete',
      { deckId: ids.decks.chemistry, cards: 'moveTo', targetDeckId: ids.decks.biology },
      { confirmed: true },
    )

    await expect(bus.execute('proposal.apply', { proposalId })).rejects.toMatchObject({
      code: 'notFound',
    })
    expect(await bus.query('card.count', { query: 'tag:chemistry::bases' })).toBe(0)
    expect(await bus.query('proposal.get', { proposalId })).toMatchObject({ status: 'pending' })
  })

  test('a proposal can create a deck and cards in it, previewed and applied together', async () => {
    const { bus } = await seededApp()
    const deckId = '00000000-0000-7000-8000-0000000000d1'

    const deck = await bus.call('ai', 'deck.create', { name: 'Physics', color: 'blue', deckId })
    if (deck.status !== 'proposed') throw new Error('expected a proposal')
    const card = await bus.call(
      'ai',
      'note.create',
      { deckId, noteTypeId: 'basic', fields: { Front: 'Speed of light?', Back: 'c' }, tags: [] },
      { proposalId: deck.proposalId },
    )
    expect(card).toMatchObject({ status: 'proposed', proposalId: deck.proposalId })
    expect(await bus.query('card.count', { query: 'deck:physics' })).toBe(0)

    await bus.execute('proposal.apply', { proposalId: deck.proposalId })

    expect(await bus.query('card.count', { query: 'deck:physics' })).toBe(1)
  })

  test('a proposed deck that already exists is reused, and later items follow it', async () => {
    const { bus, ids } = await seededApp()
    const deckId = '00000000-0000-7000-8000-0000000000d2'

    const deck = await bus.call('ai', 'deck.create', { name: 'Chemistry', color: 'blue', deckId })
    if (deck.status !== 'proposed') throw new Error('expected a proposal')
    await bus.call(
      'ai',
      'note.create',
      { deckId, noteTypeId: 'basic', fields: { Front: 'What is a buffer?', Back: 'A' }, tags: [] },
      { proposalId: deck.proposalId },
    )
    await bus.execute('proposal.apply', { proposalId: deck.proposalId })

    const { cards } = await bus.query('card.search', { query: 'buffer' })
    expect(cards).toMatchObject([{ deckId: ids.decks.chemistry }])
  })

  test('proposal.apply refuses an item whose command the AI may not propose', async () => {
    const { bus, store, ids } = await seededApp()
    // A proposal arriving through sync with a destructive item (written by a faulty client).
    await store.merge([
      {
        table: 'proposals',
        id: 'prop-1',
        hlc: '000000000000001:00000:other',
        row: {
          id: 'prop-1',
          status: 'pending',
          source: { actor: 'mcp', chatId: null },
          items: [
            {
              itemId: 'item-1',
              commandId: 'card.delete',
              params: { cardIds: [ids.cards.krebs] },
              status: 'accepted',
              preview: [],
            },
          ],
          createdAt: 0,
          closedAt: null,
        },
      },
    ])

    await expect(bus.execute('proposal.apply', { proposalId: 'prop-1' })).rejects.toMatchObject({
      code: 'failed',
    })
    expect(await bus.query('card.count', { query: '' })).toBe(5)
  })

  test('proposal.discard rejects the whole proposal', async () => {
    const { bus, proposalId, itemIds } = await proposedCards()

    await bus.execute('proposal.discard', { proposalId })

    expect(await bus.query('proposal.get', { proposalId })).toMatchObject({ status: 'discarded' })
    await expect(bus.execute('proposal.apply', { proposalId })).rejects.toMatchObject({
      code: 'failed',
    })
    // Including an included change again changes nothing, so it isn't refused; changing one is.
    await bus.execute('proposal.item.accept', { proposalId, itemId: itemIds[0]! })
    await expect(
      bus.execute('proposal.item.reject', { proposalId, itemId: itemIds[0]! }),
    ).rejects.toMatchObject({ code: 'failed' })
  })

  test('the AI withdraws its own proposal at once, but not another caller’s', async () => {
    const { bus, proposalId } = await proposedCards()

    await expect(bus.call('mcp', 'proposal.withdraw', { proposalId })).rejects.toMatchObject({
      code: 'forbidden',
    })
    expect(await bus.call('ai', 'proposal.withdraw', { proposalId })).toMatchObject({
      status: 'done',
    })

    expect(await bus.query('proposal.get', { proposalId })).toMatchObject({
      status: 'discarded',
      withdrawn: true,
    })
    expect(await bus.query('proposal.list', {})).toEqual([])
  })

  test('proposal.list lists proposals by status for the cross-device inbox', async () => {
    const { bus, proposalId } = await proposedCards()

    expect(await bus.query('proposal.list', {})).toEqual([
      expect.objectContaining({ id: proposalId, status: 'pending', items: 2, accepted: 2 }),
    ])
    expect(await bus.query('proposal.list', { status: 'applied' })).toEqual([])
  })

  test('cards applied from one proposal come out as new cards in the order they were proposed', async () => {
    const app = await seededApp()
    // Note ids chosen so that id order is the reverse of the proposed order.
    const noteIds = ['f', 'e', 'd'].map((c) => `0199a000-0000-7000-8000-${c.repeat(12)}`)
    let proposalId: string | undefined
    for (const [i, noteId] of noteIds.entries()) {
      const outcome = await app.bus.call(
        'ai',
        'note.create',
        {
          deckId: app.ids.decks.chemistry,
          noteTypeId: 'basic',
          fields: { Front: `Q${i}`, Back: 'A' },
          tags: [],
          noteId: noteId,
        },
        proposalId ? { proposalId } : {},
      )
      if (outcome.status !== 'proposed') throw new Error('expected a proposal')
      proposalId = outcome.proposalId
    }
    await app.bus.execute('proposal.apply', { proposalId: proposalId! })

    await app.bus.execute('review.start', {
      scope: { kind: 'deck', deckId: app.ids.decks.chemistry },
    })
    const session = (await app.bus.query('review.current.get'))!
    const queue = (await app.store.get('sessions', session.sessionId))!.queue
    const proposed = noteIds.map((noteId) => `${noteId}.card1`)
    expect(queue.filter((id) => proposed.includes(id))).toEqual(proposed)
  })

  test('proposal.impact.get shows what each item changes: the cards as they are and would be', async () => {
    const app = await seededApp()
    const { bus } = app
    const deckId = app.ids.decks.chemistry
    const cardIds: string[] = []
    for (const front of ['Acid?', 'Base?', 'Salt?']) {
      const note = await bus.execute('note.create', {
        deckId,
        noteTypeId: 'basic',
        fields: { Front: front, Back: 'A' },
        tags: ['chemistry::basics'],
      })
      cardIds.push(note.cardIds[0]!)
    }
    await bus.execute('card.dueDate.set', { cardIds: [cardIds[0]!], day: '2026-01-08' })
    await bus.execute('card.dueDate.set', { cardIds: [cardIds[1]!], day: '2026-02-04' })
    const reset = await bus.call('ai', 'card.forget', { cardIds }, {})
    if (reset.status !== 'proposed') throw new Error('expected a proposal')
    await bus.call(
      'ai',
      'deck.rename',
      { deckId, name: 'Chemistry I' },
      {
        proposalId: reset.proposalId,
      },
    )

    const impact = await bus.query('proposal.impact.get', { proposalId: reset.proposalId })

    expect(impact.items).toMatchObject([
      {
        kind: 'reset',
        // The card already new is left as it is; the one due later, losing more, comes first.
        unchanged: 1,
        cards: {
          total: 2,
          lines: [
            { cardId: cardIds[1], now: { state: 'review' }, after: { state: 'new', due: null } },
            { cardId: cardIds[0], now: { state: 'review' }, after: { state: 'new', due: null } },
          ],
        },
      },
      { kind: 'rename', value: { before: 'Chemistry', after: 'Chemistry I' } },
    ])
    expect(impact.cards).toBe(2)
  })

  test('the AI proposes a merge, shown with the notes it retags; applying it merges', async () => {
    const { bus, ids } = await seededApp()
    const merge = await bus.call(
      'ai',
      'topic.merge',
      { sourceId: ids.topics.cell, targetId: ids.topics.krebs },
      {},
    )
    if (merge.status !== 'proposed') throw new Error('expected a proposal')

    const impact = await bus.query('proposal.impact.get', { proposalId: merge.proposalId })
    expect(impact.items).toMatchObject([
      {
        kind: 'merge',
        value: { before: 'biology::cell', after: 'biology::krebs-cycle' },
        notes: { total: 1, lines: [{ removed: ['biology::cell'] }] },
      },
    ])

    await bus.execute('proposal.apply', { proposalId: merge.proposalId })
    expect(await bus.query('card.count', { query: 'tag:biology::krebs-cycle' })).toBe(3)
  })

  test('ui.pendingChanges.open shows the changes waiting, and only while some wait', async () => {
    const app = await seededApp()
    await expect(app.bus.execute('ui.pendingChanges.open')).rejects.toMatchObject({
      code: 'unavailable',
    })
    await app.bus.call('ai', 'deck.create', { name: 'Physics', color: 'amber' }, {})

    await app.bus.execute('ui.pendingChanges.open')

    expect(app.ui.actions).toEqual([{ type: 'pendingChanges.open' }])
  })

  test('a query picks the cards when proposed, on top of the proposal’s earlier changes', async () => {
    const app = await seededApp()
    const deckId = '0193a4b0-0000-7000-8000-000000000001'
    const made = await app.bus.call('mcp', 'deck.create', { name: 'Cells', color: 'green', deckId })
    if (made.status !== 'proposed') throw new Error('expected a proposal')
    const { proposalId } = made

    const moved = await app.bus.call(
      'mcp',
      'card.move',
      { query: 'tag:biology::cell', deckId },
      { proposalId },
    )
    // Only in the proposal so far, the deck already holds the cards the move puts there.
    const suspended = await app.bus.call(
      'mcp',
      'card.suspend',
      { query: 'deck:Cells' },
      { proposalId },
    )

    expect(moved).toMatchObject({ summary: 'The query matched 2 cards.' })
    expect(suspended).toMatchObject({ summary: 'The query matched 2 cards.' })
    const cloze = [...app.ids.cards.cloze].toSorted()
    const { items } = await app.bus.query('proposal.get', { proposalId })
    expect(items.slice(1).map((item) => item.params)).toEqual([
      { deckId, cardIds: expect.toBeOneOf([cloze, cloze.toReversed()]) },
      { cardIds: expect.toBeOneOf([cloze, cloze.toReversed()]) },
    ])
    // A card that matches once proposed isn't in it: the user accepts the cards they saw.
    await app.bus.execute('note.create', {
      deckId: app.ids.decks.molecular,
      noteTypeId: 'basic',
      fields: { Front: 'What does a ribosome make?', Back: 'Proteins' },
      tags: ['biology::cell'],
    })
    await app.bus.execute('proposal.apply', { proposalId })
    expect(await app.bus.query('card.count', { query: 'deck:Cells is:suspended' })).toBe(2)
    expect(await app.bus.query('card.count', { query: 'tag:biology::cell -deck:Cells' })).toBe(1)
  })

  test('the AI reads a bulk proposal as counts and its first cards, and pages through an item', async () => {
    const app = await seededApp()
    const tools = mcpTools()
    const read = async (input: Record<string, unknown>) =>
      JSON.parse((await tools.run(app.bus, 'proposal_get', input)).content) as {
        items: {
          params: Record<string, unknown>
          writes: Record<string, number>
          cards?: unknown
        }[]
      }
    const moved = await app.bus.call('mcp', 'card.move', {
      query: 'deck:Biology',
      deckId: app.ids.decks.chemistry,
    })
    if (moved.status !== 'proposed') throw new Error('expected a proposal')
    const { proposalId, itemId } = moved
    const { cardIds } = (await app.bus.query('proposal.get', { proposalId })).items[0]!.params as {
      cardIds: string[]
    }

    const [item] = (await read({ proposalId })).items
    expect(item).toMatchObject({
      commandId: 'card.move',
      params: { deckId: app.ids.decks.chemistry },
      writes: { cards: 3 },
      cards: { total: 3 },
    })
    expect(item!.params).not.toHaveProperty('cardIds')
    expect(item).not.toHaveProperty('preview')
    const [page] = (await read({ proposalId, itemId, cursor: '1' })).items
    expect(page!.cards).toMatchObject({
      cards: cardIds.slice(1).map((cardId) => ({ cardId, front: expect.any(String) })),
    })
  })

  test("a deck's proposal counts its cards, and shows each topic's summary under its topic", async () => {
    const { bus } = await seededApp()
    const deckId = '0199e000-0000-7000-8000-000000000002'
    const topicId = '0199e000-0000-7000-8000-000000000003'
    const deck = await bus.call('ai', 'deck.create', { name: 'Physics', color: 'blue', deckId })
    if (deck.status !== 'proposed') throw new Error('expected a proposal')
    const { proposalId } = deck
    await bus.call('ai', 'topic.create', { path: 'physics::optics', topicId }, { proposalId })
    await bus.call(
      'ai',
      'topic.summary.update',
      { topicId, markdown: 'Light bends where its speed changes.' },
      { proposalId },
    )
    await bus.call(
      'ai',
      'note.create',
      {
        deckId,
        noteTypeId: 'basicReverse',
        fields: { Front: 'Refraction', Back: 'Light bending between media' },
        tags: ['physics::optics'],
      },
      { proposalId },
    )

    const impact = await bus.query('proposal.impact.get', { proposalId })
    // A reversed note makes two cards.
    expect(impact.deck).toMatchObject({
      deckId,
      cards: 2,
      topics: [{ path: 'physics::optics', notes: 1, cards: 2, summary: true }],
    })
    expect(impact.items.map((item) => [item.kind, item.creates, item.topic])).toEqual([
      ['create', 'decks', null],
      ['create', 'topics', 'physics::optics'],
      ['summary', null, 'physics::optics'],
      ['note', 'notes', null],
    ])
    expect(impact.items[2]!.text).toMatchObject({ after: 'Light bends where its speed changes.' })
  })

  test('a proposal counts the cards its changes recalculate, by what each changes', async () => {
    const { bus, ids } = await seededApp()
    const presetId = '0199e000-0000-7000-8000-000000000001'
    await bus.execute('preset.create', { name: 'Exam', presetId })
    await bus.execute('deck.preset.set', { deckId: ids.decks.chemistry, presetId })
    const limits = await bus.call('ai', 'deck.settings.update', {
      deckId: ids.decks.molecular,
      newPerDay: 3,
    })
    if (limits.status !== 'proposed') throw new Error('expected a proposal')
    const { proposalId } = limits
    await bus.call('ai', 'preset.update', { presetId, desiredRetention: 0.95 }, { proposalId })

    // A daily limit recalculates nothing; the preset's retention, its decks' cards.
    const impact = await bus.query('proposal.impact.get', { proposalId })
    expect(impact.items.map((item) => item.rescheduled)).toEqual([0, 2])
    expect(
      await bus.query('review.reschedule.count', {
        commandId: 'proposal.apply',
        params: { proposalId },
      }),
    ).toEqual({ cards: 2, decks: 1 })
  })

  test('an edited deck reads as edited, and the cards in it keep it in the proposal', async () => {
    const { bus } = await seededApp()
    const deck = await bus.call('ai', 'deck.create', { name: 'Physics', color: 'amber' })
    if (deck.status !== 'proposed') throw new Error('expected a proposal')
    const { proposalId } = deck
    const { deckId } = deck.result as { deckId: string }
    const card = await bus.call(
      'ai',
      'note.create',
      { deckId, noteTypeId: 'basic', fields: { Front: 'c?', Back: '3e8 m/s' }, tags: [] },
      { proposalId },
    )
    if (card.status !== 'proposed') throw new Error('expected a proposal')
    const statuses = async () =>
      (await bus.query('proposal.get', { proposalId })).items.map((item) => item.status)

    await bus.execute('proposal.item.update', {
      proposalId,
      itemId: deck.itemId,
      patch: { name: 'Mechanics' },
    })

    const impact = await bus.query('proposal.impact.get', { proposalId })
    expect(impact.items.map((item) => [item.value?.after ?? null, item.error])).toEqual([
      ['Mechanics', null],
      [null, null],
    ])
    await expect(
      bus.call('ai', 'proposal.item.withdraw', { proposalId, itemId: deck.itemId }),
    ).rejects.toMatchObject({ code: 'failed' })
    await bus.execute('proposal.item.reject', { proposalId, itemId: deck.itemId })
    expect(await statuses()).toEqual(['rejected', 'rejected'])
    await bus.execute('proposal.item.accept', { proposalId, itemId: card.itemId })
    expect(await statuses()).toEqual(['accepted', 'accepted'])
    await bus.execute('proposal.apply', { proposalId })
    expect(await bus.query('card.count', { query: 'deck:Mechanics' })).toBe(1)
  })

  test('the AI withdraws one change of its proposal, but not one a later change builds on', async () => {
    const { bus } = await seededApp()
    const topic = await bus.call('ai', 'topic.create', { path: 'core::2k', title: 'Core 2k' })
    if (topic.status !== 'proposed') throw new Error('expected a proposal')
    const { topicId } = topic.result as { topicId: string }
    const summary = await bus.call(
      'ai',
      'topic.summary.update',
      { topicId, markdown: 'The first 2,000 words.' },
      { proposalId: topic.proposalId },
    )
    if (summary.status !== 'proposed') throw new Error('expected a proposal')
    const withdraw = (itemId: string) =>
      bus.call('ai', 'proposal.item.withdraw', { proposalId: topic.proposalId, itemId })

    await expect(withdraw(topic.itemId)).rejects.toMatchObject({ code: 'failed' })
    await withdraw(summary.itemId)
    expect((await bus.query('proposal.get', { proposalId: topic.proposalId })).items).toHaveLength(
      1,
    )
    await withdraw(topic.itemId)
    expect(await bus.query('proposal.get', { proposalId: topic.proposalId })).toMatchObject({
      status: 'discarded',
      withdrawn: true,
    })
  })

  test("an MCP client sees every deck, and a card's position beside its fields", async () => {
    const app = await seededApp()
    const mcp = mcpTools()
    const read = async (name: string, input: unknown) =>
      JSON.parse((await mcp.run(app.bus, name, input, 'Claude')).content)

    expect((await read('deck_list', {})).map((deck: { path: string }) => deck.path)).toEqual([
      'Biology',
      'Biology::Molecular',
      'Chemistry',
    ])
    const { cards } = await read('card_search', {
      query: 'note:Basic',
      fields: ['Front'],
      sort: { by: 'position' },
    })
    expect(cards).toMatchObject([
      {
        noteId: app.ids.notes.krebs,
        state: 'new',
        position: 1,
        fields: { Front: expect.any(String) },
      },
    ])
    expect(cards[0].id).toBe(app.ids.cards.krebs)

    const all = await read('card_search', { query: '', limit: 1 })
    expect(all).toMatchObject({ total: 5, cards: [{ id: expect.any(String) }] })
    expect(all.cards[0].answer).toBeDefined()
    expect(await read('card_search', { query: '', notes: true, limit: 1 })).toMatchObject({
      total: 3,
    })
    expect(await read('card_count', { query: '', notes: true })).toBe(3)

    const tagged = await mcp.run(
      app.bus,
      'note_tags_update',
      { query: '', first: { count: 2 }, add: ['first-two'] },
      'Claude',
    )
    expect(tagged.content).toContain('of 2 notes (its first 2 notes)')
    const [proposal] = await app.bus.query('proposal.list', {})
    const { items } = await app.bus.query('proposal.get', { proposalId: proposal!.id })
    expect(items[0]!.params).toMatchObject({
      noteIds: [app.ids.notes.krebs, app.ids.notes.acid],
    })
    expect(tagged.content).toMatch(
      /From "What does one turn.*\(position 1\) to .*\(position 2\); the next is .*\(position 3\)/,
    )

    const { cards: tagged2 } = await read('card_search', { query: 'note:Basic', fields: ['tags'] })
    expect(tagged2[0].fields).toEqual({ tags: 'biology::krebs-cycle' })
    expect(await read('card_get', { cardId: app.ids.cards.krebs })).toMatchObject({
      deck: 'Biology::Molecular',
      tags: ['biology::krebs-cycle'],
    })

    const proposalView = await read('proposal_get', {
      proposalId: proposal!.id,
      itemId: items[0]!.itemId,
    })
    expect(proposalView.items[0]).toMatchObject({
      status: 'included',
      cards: { total: 2, cards: [{ noteId: app.ids.notes.krebs, front: expect.any(String) }, {}] },
    })
    expect(
      await read('proposal_item_withdraw', { proposalId: proposal!.id, itemId: items[0]!.itemId }),
    ).toMatchObject({ withdrawn: items[0]!.itemId, proposalWithdrawn: true })
  })

  test('a change previews the rows it writes, though an earlier one in its proposal wrote them too', async () => {
    const { bus } = await seededApp()
    const first = await bus.call('ai', 'note.tags.update', { query: '', add: ['a'] })
    if (first.status !== 'proposed') throw new Error('expected a proposal')
    const second = await bus.call(
      'ai',
      'note.tags.update',
      { query: 'tag:biology', add: ['b'] },
      { proposalId: first.proposalId },
    )
    if (second.status !== 'proposed') throw new Error('expected a proposal')
    const { items } = await bus.query('proposal.get', { proposalId: first.proposalId })
    const notes = (itemId: string) =>
      items.find((item) => item.itemId === itemId)!.preview.filter((c) => c.table === 'notes')
    expect(notes(first.itemId)).toHaveLength(3)
    expect(notes(second.itemId)).toHaveLength(2)
  })

  test('a closed proposal keeps only its cards’ and schedules’ rows; library.compact trims one closed before', async () => {
    const app = await seededApp()
    const { bus, store } = app
    const retag = await bus.call('ai', 'note.tags.update', { query: '', add: ['a'] })
    const open = await bus.call('ai', 'note.tags.update', { query: '', add: ['b'] })
    if (retag.status !== 'proposed' || open.status !== 'proposed') {
      throw new Error('expected proposals')
    }
    const tables = async (proposalId: string) => [
      ...new Set(
        (await store.get('proposals', proposalId))!.items.flatMap((item) =>
          item.preview.map((change) => change.table),
        ),
      ),
    ]
    const whole = (await store.get('proposals', retag.proposalId))!
    await bus.execute('proposal.discard', { proposalId: retag.proposalId })
    expect(await tables(retag.proposalId)).toEqual([])

    await store.transaction(
      (tx) => tx.put('proposals', { ...whole, status: 'discarded', closedAt: app.clock.now() }),
      { hlc: formatHlc({ ms: app.clock.now(), counter: 0, node: 'older' }) },
    )
    expect(await bus.execute('library.compact', undefined, { confirmed: true })).toEqual({
      proposals: 1,
    })
    expect(await tables(retag.proposalId)).toEqual([])
    expect(await tables(open.proposalId)).toContain('notes')
    expect(await bus.execute('library.compact', undefined, { confirmed: true })).toEqual({
      proposals: 0,
    })
  })

  test('proposal: finds the cards a proposal changes, or one of its items, pending or applied', async () => {
    const app = await seededApp()
    const cloze = [...app.ids.cards.cloze].toSorted()
    const suspended = await app.bus.call('ai', 'card.suspend', { cardIds: cloze })
    if (suspended.status !== 'proposed') throw new Error('expected a proposal')
    const { proposalId } = suspended
    await app.bus.call(
      'ai',
      'card.flag',
      { cardIds: [app.ids.cards.krebs], flag: 'red' },
      {
        proposalId,
      },
    )
    const found = async (query: string) =>
      (await app.bus.query('card.search', { query, idsOnly: true })).cardIds.toSorted()

    const { items } = await app.bus.query('proposal.impact.get', { proposalId })
    expect(items[0]!.browse).toBe(queryTerm('proposal', `${proposalId}/${suspended.itemId}`))
    expect(await found(items[0]!.browse!)).toEqual(cloze)
    expect(await found(queryTerm('proposal', proposalId))).toEqual(
      [...cloze, app.ids.cards.krebs].toSorted(),
    )
    await app.bus.execute('proposal.apply', { proposalId })
    expect(await found(`${queryTerm('proposal', proposalId)} is:suspended`)).toEqual(cloze)
  })
})
