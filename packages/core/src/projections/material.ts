import { defineProjection } from './define.ts'

export const materialsProjection = defineProjection({
  name: 'materials',
  version: 1,
  tables: ['materials'],
  handles: [
    'MaterialAdded',
    'MaterialRestored',
    'MaterialRemoved',
    'MaterialUpdated',
    'ReadingPositionSet',
  ],
  async apply(event, tables) {
    const id = event.entity.id
    switch (event.type) {
      case 'MaterialAdded':
      case 'MaterialRestored':
        return tables.put('materials', { id, deleted: false, ...event.data.material })
      case 'MaterialRemoved':
        return tables.put('materials', {
          id,
          deleted: true,
          ...event.data.material,
          markdown: null,
        })
    }
    const row = await tables.get('materials', id)
    if (!row) return
    if (event.type === 'ReadingPositionSet')
      return tables.put('materials', { ...row, lastPage: event.data.page })
    const { previous: _previous, ...fields } = event.data
    const changes = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined))
    return tables.put('materials', { ...row, ...changes })
  },
})

export const highlightsProjection = defineProjection({
  name: 'highlights',
  version: 1,
  tables: ['highlights'],
  handles: [
    'HighlightCreated',
    'HighlightRestored',
    'HighlightDeleted',
    'HighlightNoteUpdated',
    'HighlightCardLinked',
  ],
  async apply(event, tables) {
    const id = event.entity.id
    const existing = await tables.get('highlights', id)
    switch (event.type) {
      case 'HighlightCreated':
      case 'HighlightRestored':
        return tables.put('highlights', {
          id,
          deleted: false,
          cardIds: existing?.cardIds ?? [],
          ...event.data.highlight,
        })
      case 'HighlightDeleted':
        return tables.put('highlights', {
          id,
          deleted: true,
          cardIds: existing?.cardIds ?? [],
          ...event.data.highlight,
          text: '',
          note: null,
        })
    }
    if (!existing) return
    if (event.type === 'HighlightNoteUpdated')
      return tables.put('highlights', { ...existing, note: event.data.note })
    const others = existing.cardIds.filter((cardId) => cardId !== event.data.cardId)
    return tables.put('highlights', {
      ...existing,
      cardIds: event.data.linked ? [...others, event.data.cardId].toSorted() : others,
    })
  },
})

export const proposalsProjection = defineProjection({
  name: 'proposals',
  version: 1,
  tables: ['proposals'],
  handles: [
    'ProposalCreated',
    'ProposalItemAdded',
    'ProposalItemStatusChanged',
    'ProposalItemUpdated',
    'ProposalStatusChanged',
  ],
  async apply(event, tables) {
    const id = event.entity.id
    if (event.type === 'ProposalCreated') {
      return tables.put('proposals', {
        id,
        status: 'pending',
        source: event.data.source,
        items: [],
        createdAt: event.data.createdAt,
        closedAt: null,
      })
    }
    const row = await tables.get('proposals', id)
    if (!row) return
    switch (event.type) {
      case 'ProposalItemAdded':
        return tables.put('proposals', { ...row, items: [...row.items, event.data.item] })
      case 'ProposalItemStatusChanged': {
        const { itemId, status } = event.data
        const items = row.items.map((item) => (item.itemId === itemId ? { ...item, status } : item))
        return tables.put('proposals', { ...row, items })
      }
      case 'ProposalItemUpdated': {
        const { itemId, params, preview } = event.data
        const items = row.items.map((item) =>
          item.itemId === itemId ? { ...item, params, preview } : item,
        )
        return tables.put('proposals', { ...row, items })
      }
      case 'ProposalStatusChanged':
        return tables.put('proposals', {
          ...row,
          status: event.data.status,
          closedAt: event.data.status === 'pending' ? null : event.data.at,
        })
    }
  },
})
