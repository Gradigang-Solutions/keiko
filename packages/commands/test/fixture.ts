import { createTestApp, type TestApp } from '../src/testing/index.ts'

/**
 * A small library: Biology › Molecular and Chemistry decks; a basic card, a reverse note
 * (two cards) and a cloze note (two cards) across topics `biology::krebs-cycle`,
 * `biology::cell` and `chemistry::acids`.
 */
export async function seededApp(): Promise<TestApp & { ids: Awaited<ReturnType<typeof seed>> }> {
  const app = createTestApp()
  return { ...app, ids: await seed(app) }
}

export async function seed({ bus }: TestApp) {
  const biology = (await bus.execute('deck.create', { name: 'Biology', color: 'green' })).deckId
  const molecular = (
    await bus.execute('deck.create', { name: 'Molecular', color: 'green', parentId: biology })
  ).deckId
  const chemistry = (await bus.execute('deck.create', { name: 'Chemistry', color: 'amber' })).deckId
  const krebs = await bus.execute('card.create', {
    deckId: molecular,
    type: 'basic',
    front: 'What does one turn of the Krebs cycle yield?',
    back: '3 NADH, 1 FADH2, 1 GTP',
    tags: ['biology::krebs-cycle'],
  })
  const acid = await bus.execute('card.create', {
    deckId: chemistry,
    type: 'basicReverse',
    front: 'pH of a neutral solution',
    back: '7',
    tags: ['chemistry::acids'],
  })
  const cloze = await bus.execute('card.create', {
    deckId: molecular,
    type: 'cloze',
    front: 'The {{c1::mitochondrion}} makes most of the cell’s {{c2::ATP}}.',
    back: '',
    tags: ['biology::cell'],
  })
  const topics = await bus.query('topic.list', {})
  const topic = (path: string) => topics.find((t) => t.path === path)!.id
  return {
    decks: { biology, molecular, chemistry },
    cards: { krebs: krebs.cardIds[0]!, acid: acid.cardIds, cloze: cloze.cardIds },
    topics: {
      biology: topic('biology'),
      krebs: topic('biology::krebs-cycle'),
      cell: topic('biology::cell'),
      chemistry: topic('chemistry'),
      acids: topic('chemistry::acids'),
    },
  }
}
