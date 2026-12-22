import type { StatsCard } from '@keiko/commands'
import { Input } from '@keiko/ui-web/components/input'
import { useState } from 'react'
import { useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { FormDialog } from '@/shared/ui/dialogs/FormDialog'
import { FormField } from '@/shared/ui/forms/FormField'
import { changesOf, withOption } from '../../lib/cardDraft'
import { CardFields } from './CardFields'

export function CardDialog({ card, onClose }: { card: StatsCard; onClose: () => void }) {
  const t = useT()
  const run = useRun()
  const [draft, setDraft] = useState(card)
  const unfinished =
    draft.figures?.length === 0 || draft.scope?.deckId === '' || draft.scope?.topicId === ''
  return (
    <FormDialog
      title={t(`stats.kind.${card.kind}`)}
      description={t(`stats.about.${card.kind}`)}
      submitLabel={t('editor.save')}
      submitDisabled={unfinished}
      gap="4"
      phoneLayout="sheet"
      onClose={onClose}
      onSubmit={() => {
        run('stats.card.update', { statsCardId: card.id, ...changesOf(draft) })
        onClose()
      }}
    >
      <FormField label={t('stats.field.title')} htmlFor="stats-card-title">
        <Input
          id="stats-card-title"
          dir="auto"
          maxLength={80}
          value={draft.title ?? ''}
          placeholder={t('stats.titleAutomatic')}
          onChange={(event) => setDraft(withOption(draft, 'title', event.target.value))}
        />
      </FormField>
      <CardFields card={draft} onChange={setDraft} />
    </FormDialog>
  )
}
