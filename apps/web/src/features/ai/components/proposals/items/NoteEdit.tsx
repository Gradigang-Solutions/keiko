import type { ProposalRow } from '@keiko/core'
import { Button } from '@keiko/ui-web/components/button'
import { useState } from 'react'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useOpenWork } from '@/shared/hooks/screen/useOpenWork'
import { useT } from '@/shared/hooks/i18n/useT'
import { editsTyped } from '../../../lib/editsTyped'
import type { ItemImpact } from '../../../lib/types'

export function NoteEdit({
  proposal,
  impact,
  onDone,
}: {
  proposal: ProposalRow
  impact: ItemImpact
  onDone: () => void
}) {
  const t = useT()
  const { bus } = useDevice()
  const fields = impact.note?.fields ?? []
  const [typed, setTyped] = useState<Record<string, string>>({})
  useOpenWork(true)
  const save = async () => {
    for (const { itemId, patch } of editsTyped(proposal, fields, typed))
      await bus.execute('proposal.item.update', { proposalId: proposal.id, itemId, patch })
    onDone()
  }
  return (
    <div className="flex flex-col gap-2 px-4 py-3">
      {fields.map(({ id, name, value }) => (
        <label key={id} className="flex flex-col gap-1 text-meta text-ink-4">
          <span dir="auto">{name}</span>
          <textarea
            dir="auto"
            value={typed[id] ?? value}
            rows={2}
            onChange={(event) => setTyped({ ...typed, [id]: event.target.value })}
            className="rounded-md border border-line bg-surface px-2.5 py-1.5 text-body text-ink-1"
          />
        </label>
      ))}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onDone}>
          {t('dialog.cancel')}
        </Button>
        <Button
          size="sm"
          onClick={() => void save().catch((error: unknown) => reportFailure(t, error))}
        >
          {t('editor.save')}
        </Button>
      </div>
    </div>
  )
}
