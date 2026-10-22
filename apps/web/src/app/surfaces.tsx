import { useState } from 'react'
import { useUiAction } from '@/lib/actions'
import { NewTopicDialog } from '@/features/create'
import { CardEditorDialog, NewCardDialog, type NewCardRequest } from '@/features/cards'
import { AccountSurfaces } from '@/features/account'
import { NewDeckDialog, PresetDialog } from '@/features/decks'
import { ExportDialog } from '@/features/export'
import { ImportDialog } from '@/features/import'
import { SearchDialog } from '@/features/search'
import { PendingChanges } from '@/features/ai'

export function Surfaces() {
  const [newCard, setNewCard] = useState<NewCardRequest | null>(null)
  const [newDeck, setNewDeck] = useState<{ parentId?: string | undefined } | null>(null)
  const [newTopic, setNewTopic] = useState<{ parentId?: string | undefined } | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [preset, setPreset] = useState<string | null>(null)
  useUiAction('newCard.open', ({ type: _type, ...request }) => setNewCard(request))
  useUiAction('newDeck.open', ({ type: _type, ...request }) => setNewDeck(request))
  useUiAction('newTopic.open', ({ type: _type, ...request }) => setNewTopic(request))
  useUiAction('cardEditor.open', ({ cardId }) => setEditing(cardId))
  useUiAction('cardEditor.close', () => setEditing(null))
  useUiAction('presetEditor.open', ({ presetId }) => setPreset(presetId))
  return (
    <>
      <NewCardDialog request={newCard} onClose={() => setNewCard(null)} />
      <NewDeckDialog request={newDeck} onClose={() => setNewDeck(null)} />
      <NewTopicDialog request={newTopic} onClose={() => setNewTopic(null)} />
      <ImportDialog />
      <ExportDialog />
      <SearchDialog />
      <AccountSurfaces />
      <PendingChanges />
      {preset && <PresetDialog presetId={preset} open onClose={() => setPreset(null)} />}
      <CardEditorDialog cardId={editing} onClose={() => setEditing(null)} />
    </>
  )
}
