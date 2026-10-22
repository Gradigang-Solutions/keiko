import { Checkbox } from '@keiko/ui-web/components/checkbox'
import { Progress } from '@keiko/ui-web/components/progress'
import { RadioGroup } from '@keiko/ui-web/components/radio-group'
import { useState } from 'react'
import { useDevice } from '@/lib/device/DeviceContext'
import { reportFailure } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { Confirm } from '@/components/dialogs/Confirm'
import { DeckSelect } from '@/components/decks/DeckSelect'
import { RadioOption } from '@/components/forms/RadioOption'
import { useSubtree } from '../deckTree'

/** Deletes a deck with its subdecks, its cards deleted or moved; with their history, it purges. */
export function DeleteDeckDialog({
  deck,
  open,
  onClose,
}: {
  deck: { id: string; name: string }
  open: boolean
  onClose: () => void
}) {
  const t = useT()
  const { bus } = useDevice()
  const [cards, setCards] = useState<'delete' | 'moveTo'>('delete')
  const [target, setTarget] = useState<string | null>(null)
  const [withHistory, setWithHistory] = useState(false)
  const [purging, setPurging] = useState<{ share: number | null } | null>(null)
  const purge = cards === 'delete' && withHistory
  const doomed = useSubtree(deck.id)
  const ready =
    cards === 'delete' || (target !== null && doomed !== undefined && !doomed.has(target))
  const fail = (error: unknown) => reportFailure(t, error)
  const remove = () =>
    void bus
      .execute(
        'deck.delete',
        {
          deckId: deck.id,
          cards,
          ...(cards === 'moveTo' && target ? { targetDeckId: target } : {}),
        },
        { confirmed: true },
      )
      .then(() => bus.execute('nav.decks.open'))
      .catch(fail)
  const purgeAll = () => {
    setPurging({ share: null })
    void bus
      .execute(
        'deck.purge',
        { deckId: deck.id },
        {
          confirmed: true,
          onProgress: ({ done, total }) => setPurging({ share: total ? done / total : null }),
        },
      )
      .then(() => bus.execute('nav.decks.open'))
      .catch(fail)
      .finally(() => {
        setPurging(null)
        onClose()
      })
  }
  return (
    <Confirm
      open={open}
      onOpenChange={(on) => !on && onClose()}
      title={t('decks.deleteTitle', { deck: deck.name })}
      body={t(purge ? 'decks.purgeBody' : 'decks.deleteBody')}
      action={t('decks.delete')}
      destructive
      disabled={!ready}
      busy={purging !== null}
      stay={purge}
      onConfirm={purge ? purgeAll : remove}
    >
      <RadioGroup value={cards} onValueChange={(v) => setCards(v as 'delete' | 'moveTo')}>
        <RadioOption value="delete">{t('decks.deleteCards')}</RadioOption>
        <RadioOption value="moveTo">{t('decks.moveCards')}</RadioOption>
      </RadioGroup>
      {cards === 'delete' && (
        <label className="flex items-start gap-2.5 text-body">
          <Checkbox
            className="mt-0.5"
            checked={withHistory}
            onCheckedChange={(state) => setWithHistory(state === true)}
          />
          <span className="flex flex-col gap-0.5">
            {t('decks.deleteHistory')}
            <span className="text-ui text-ink-3">{t('decks.deleteHistoryHint')}</span>
            {purge && <span className="text-ui font-medium text-red">{t('decks.cantUndo')}</span>}
          </span>
        </label>
      )}
      {purging && (
        <div className="flex flex-col gap-1.5">
          <span className="text-ui text-ink-3">{t('decks.purging')}</span>
          <Progress value={purging.share === null ? null : purging.share * 100} />
        </div>
      )}
      {cards === 'moveTo' && (
        <DeckSelect value={target} onChange={setTarget} exclude={doomed ?? new Set([deck.id])} />
      )}
    </Confirm>
  )
}
