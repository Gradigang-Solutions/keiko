import { DEFAULT_DECK_COLOR, type DeckColor, type ProposalRow } from '@keiko/core'
import { Input } from '@keiko/ui-web/components/input'
import { useEffect, useState } from 'react'
import { DeckSelect } from '@/components/decks/DeckSelect'
import { FormField } from '@/components/forms/FormField'
import { useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import type { DeckImpact } from '../types'

/** The proposed deck's name and parent, renamed or moved before it's created. */
export function DeckFields({ proposal, deck }: { proposal: ProposalRow; deck: DeckImpact }) {
  const t = useT()
  const run = useRun()
  const item = proposal.items.find((i) => i.itemId === deck.itemId)
  const params = (item?.params ?? {}) as { parentId?: string | null; color?: DeckColor }
  const [name, setName] = useState(deck.name)
  useEffect(() => setName(deck.name), [deck.name])
  const pending = proposal.status === 'pending'
  const patch = (change: Record<string, string | null>) =>
    run('proposal.item.update', { proposalId: proposal.id, itemId: deck.itemId, patch: change })
  const rename = () => {
    if (name.trim() && name.trim() !== deck.name) patch({ name: name.trim() })
    else setName(deck.name)
  }
  return (
    <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
      <FormField label={t('ask.deck.name')} htmlFor="deck-proposal-name">
        <Input
          id="deck-proposal-name"
          dir="auto"
          value={name}
          maxLength={100}
          disabled={!pending}
          onChange={(event) => setName(event.target.value)}
          onBlur={rename}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur()
          }}
        />
      </FormField>
      <FormField label={t('ask.deck.inside')} htmlFor="deck-proposal-parent">
        {pending ? (
          <DeckSelect
            id="deck-proposal-parent"
            value={params.parentId ?? null}
            none={t('newDeck.topLevel')}
            onChange={(parentId) =>
              patch(
                parentId
                  ? { parentId }
                  : { parentId: null, color: params.color ?? DEFAULT_DECK_COLOR },
              )
            }
          />
        ) : (
          <span dir="auto" className="py-1.5 text-body text-ink-2">
            {deck.parent ?? t('newDeck.topLevel')}
          </span>
        )}
      </FormField>
    </div>
  )
}
