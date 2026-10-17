import { Dialog, DialogContent, DialogTitle } from '@keiko/ui-web/components/dialog'
import { useState } from 'react'
import { useUiAction } from '@/lib/actions'
import {
  NewCardDialog,
  type NewCardRequest,
  NewDeckDialog,
  NewTopicDialog,
} from '@/features/create'
import { AccountSurfaces } from '@/features/account'
import { PresetDialog } from '@/features/decks'
import { ExportDialog } from '@/features/export'
import { ImportDialog } from '@/features/import'
import { SearchDialog } from '@/features/search'
import { CardEditor } from '@/features/editor'
import { useT } from '@/lib/language'
import { PendingChanges } from '@/features/ai'

/**
 * What `ui.*` commands open over any screen: the create modals (10), the card editor for a card
 * shown elsewhere (Review's ⌘E), a preset's settings, import and export, and the account's
 * dialogs, the changes the AI or MCP left pending. Browse docks its own editor.
 */
export function Surfaces() {
  const t = useT()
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
      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent
          showCloseButton={false}
          className="top-10 flex h-[calc(100vh-5rem)] translate-y-0 flex-col gap-0 overflow-hidden p-0 sm:max-w-[720px]"
        >
          <DialogTitle className="sr-only">{t('editor.card')}</DialogTitle>
          {editing && <CardEditor cardId={editing} onClose={() => setEditing(null)} />}
        </DialogContent>
      </Dialog>
    </>
  )
}
