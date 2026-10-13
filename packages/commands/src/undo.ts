import type { KeikoEvent } from '@keiko/core'
import type { CommandContext, RunEvents } from './define.ts'

/**
 * Appends the compensating event for each event of a run, newest first. Every event type has an
 * inverse: value changes carry `previous`, deletions carry a snapshot. History is never rewritten.
 */
export async function revertEvents(ctx: CommandContext, run: RunEvents): Promise<void> {
  for (const event of run.events.toReversed()) await revert(ctx, event)
}

function swap<D extends { previous: object }>(data: D) {
  const { previous, ...current } = data
  return { ...previous, previous: current }
}

async function revert(ctx: CommandContext, event: KeikoEvent): Promise<void> {
  const id = event.entity.id
  const { emit } = ctx.store
  switch (event.type) {
    case 'SettingChanged': {
      const { key, value, previous } = event.data
      return emit('SettingChanged', key, { key, value: previous, previous: value })
    }
    case 'ShortcutChanged': {
      const { commandId, keys, previous } = event.data
      return emit('ShortcutChanged', commandId, { commandId, keys: previous, previous: keys })
    }
    case 'NoteTypeCreated':
    case 'NoteTypeRestored':
      return emit('NoteTypeDeleted', id, event.data)
    case 'NoteTypeDeleted':
      return emit('NoteTypeRestored', id, event.data)
    case 'NoteTypeUpdated':
      return emit('NoteTypeUpdated', id, swap(event.data))
    case 'NoteCreated':
    case 'NoteRestored':
      return emit('NoteDeleted', id, event.data)
    case 'NoteDeleted':
      return emit('NoteRestored', id, event.data)
    case 'NoteFieldsUpdated':
      return emit('NoteFieldsUpdated', id, {
        fields: event.data.previous,
        previous: event.data.fields,
      })
    case 'NoteTagsChanged':
      return emit('NoteTagsChanged', id, { add: event.data.remove, remove: event.data.add })
    case 'NoteRetyped':
      return emit('NoteRetyped', id, {
        ...event.data.previous,
        previous: { noteTypeId: event.data.noteTypeId, fields: event.data.fields },
      })
    case 'CardCreated':
    case 'CardRestored':
      return emit('CardDeleted', id, { card: event.data.card })
    case 'CardDeleted':
      return emit('CardRestored', id, event.data)
    case 'CardSlotChanged':
      return emit('CardSlotChanged', id, { slot: event.data.previous, previous: event.data.slot })
    case 'CardMoved':
      return emit('CardMoved', id, { deckId: event.data.previous, previous: event.data.deckId })
    case 'CardSuspended':
      return emit('CardSuspended', id, { suspended: !event.data.suspended })
    case 'CardBuried':
      return emit('CardBuried', id, {
        buriedUntil: event.data.previous,
        previous: event.data.buriedUntil,
      })
    case 'CardFlagged':
      return emit('CardFlagged', id, { flag: event.data.previous, previous: event.data.flag })
    case 'DeckCreated':
    case 'DeckRestored':
      return emit('DeckDeleted', id, event.data)
    case 'DeckDeleted':
      return emit('DeckRestored', id, event.data)
    case 'DeckRenamed':
      return emit('DeckRenamed', id, { name: event.data.previous, previous: event.data.name })
    case 'DeckColorChanged':
      return emit('DeckColorChanged', id, {
        color: event.data.previous,
        previous: event.data.color,
      })
    case 'DeckMoved':
      return emit('DeckMoved', id, { parentId: event.data.previous, previous: event.data.parentId })
    case 'ScheduleChanged':
      return emit('ScheduleChangeUndone', id, event.data)
    case 'ScheduleChangeUndone':
      return emit('ScheduleChanged', id, event.data)
    case 'DeckPresetSet':
      return emit('DeckPresetSet', id, {
        presetId: event.data.previous,
        previous: event.data.presetId,
      })
    case 'PresetCreated':
    case 'PresetRestored':
      return emit('PresetDeleted', id, event.data)
    case 'PresetDeleted':
      return emit('PresetRestored', id, event.data)
    case 'PresetRenamed':
      return emit('PresetRenamed', id, { name: event.data.previous, previous: event.data.name })
    case 'PresetSettingsUpdated':
      return emit('PresetSettingsUpdated', id, {
        settings: event.data.previous,
        previous: event.data.settings,
      })
    case 'DeckSettingsUpdated':
      return emit('DeckSettingsUpdated', id, {
        settings: event.data.previous,
        previous: event.data.settings,
      })
    case 'TopicCreated':
    case 'TopicRestored':
      return emit('TopicDeleted', id, event.data)
    case 'TopicDeleted':
      return emit('TopicRestored', id, event.data)
    case 'TopicUpdated':
      return emit('TopicUpdated', id, swap(event.data))
    case 'TopicRenamed':
      return emit('TopicRenamed', id, { path: event.data.previous, previous: event.data.path })
    case 'TopicPinned':
      return emit('TopicPinned', id, { pinned: !event.data.pinned })
    case 'ReviewRecorded':
      return emit('ReviewUndone', id, { review: event.data })
    case 'ReviewUndone':
      return emit('ReviewRecorded', id, event.data.review)
    case 'MaterialAdded':
    case 'MaterialRestored':
      return emit('MaterialRemoved', id, event.data)
    case 'MaterialRemoved':
      return emit('MaterialRestored', id, event.data)
    case 'MaterialUpdated':
      return emit('MaterialUpdated', id, swap(event.data))
    case 'HighlightCreated':
    case 'HighlightRestored':
      return emit('HighlightDeleted', id, event.data)
    case 'HighlightDeleted':
      return emit('HighlightRestored', id, event.data)
    case 'HighlightNoteUpdated':
      return emit('HighlightNoteUpdated', id, {
        note: event.data.previous,
        previous: event.data.note,
      })
    case 'HighlightCardLinked':
      return emit('HighlightCardLinked', id, {
        cardId: event.data.cardId,
        linked: !event.data.linked,
      })
    case 'ProposalStatusChanged':
      return emit('ProposalStatusChanged', id, {
        status: event.data.previous,
        previous: event.data.status,
        at: event.data.at,
      })
    case 'ProposalItemStatusChanged':
      return emit('ProposalItemStatusChanged', id, {
        itemId: event.data.itemId,
        status: event.data.previous,
        previous: event.data.status,
      })
    // Records of what happened, not undoable changes: interactions, session state, reading
    // position, and how a proposal was created or edited.
    case 'ReadingPositionSet':
    case 'ProposalCreated':
    case 'ProposalItemAdded':
    case 'ProposalItemUpdated':
    case 'ReviewInteractionRecorded':
    case 'SessionStarted':
    case 'SessionRevealed':
    case 'SessionEnded':
      return
    // Imports aren't undone: an unfinished one is aborted (`import.abort`), a finished one is
    // ordinary data.
    case 'ImportStarted':
    case 'ImportStepDone':
    case 'ImportFinished':
    case 'ImportAborted':
    case 'ImportedHistoryRemoved':
    case 'MediaAdded':
    case 'MediaRemoved':
      return
    // Who uses the device: signing in and out are never undone.
    case 'AccountSignedIn':
    case 'AccountSignedOut':
    case 'OfflineChosen':
      return
    default: {
      // A new event type must say how it's undone (or that it isn't): never a silent partial undo.
      const unhandled: never = event
      throw new Error(`No inverse for ${(unhandled as KeikoEvent).type}`)
    }
  }
}

/** `undo` for commands whose events fully describe the change. */
export const undoByRevert = async (
  _params: unknown,
  _result: unknown,
  ctx: CommandContext,
  run: RunEvents,
) => revertEvents(ctx, run)
