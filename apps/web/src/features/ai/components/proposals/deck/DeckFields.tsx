import { DEFAULT_DECK_COLOR, type DeckColor, type ProposalRow } from '@keiko/core'
import { Input } from '@keiko/ui-web/components/input'
import { useEffect, useId, useState } from 'react'
import { DeckSelect } from '@/features/decks'
import { FormField } from '@/shared/ui/forms/FormField'
import { useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { composing } from '@/shared/lib/composing'
import type { DeckSection } from '../../../lib/types'

export function DeckFields({
  proposal,
  deck,
}: {
  proposal: ProposalRow
  deck: DeckSection & { itemId: string }
}) {
  const t = useT()
  const run = useRun()
  const item = proposal.items.find((i) => i.itemId === deck.itemId)
  const params = (item?.params ?? {}) as { parentId?: string | null; color?: DeckColor }
  const id = useId()
  const proposed = deck.proposedName ?? deck.name
  const [name, setName] = useState(proposed)
  useEffect(() => setName(proposed), [proposed])
  const pending = proposal.status === 'pending'
  const parentProposed = proposal.items.some(
    (i) => params.parentId && (i.params as { deckId?: string } | null)?.deckId === params.parentId,
  )
  const patch = (change: Record<string, string | null>) =>
    run('proposal.item.update', { proposalId: proposal.id, itemId: deck.itemId, patch: change })
  const rename = () => {
    if (name.trim() && name.trim() !== proposed) patch({ name: name.trim() })
    else setName(proposed)
  }
  return (
    <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
      <FormField label={t('ask.deck.name')} htmlFor={`${id}-name`}>
        <Input
          id={`${id}-name`}
          dir="auto"
          value={name}
          maxLength={100}
          disabled={!pending}
          onChange={(event) => setName(event.target.value)}
          onBlur={rename}
          onKeyDown={(event) => {
            if (composing(event)) return
            if (event.key === 'Enter') event.currentTarget.blur()
          }}
        />
      </FormField>
      <FormField label={t('ask.deck.inside')} htmlFor={`${id}-parent`}>
        {pending && !parentProposed ? (
          <DeckSelect
            id={`${id}-parent`}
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
