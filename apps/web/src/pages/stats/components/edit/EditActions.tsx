import { Button } from '@keiko/ui-web/components/button'
import { FoldVertical, Plus, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { usePhone } from '@/shared/hooks/usePhone'
import { useStatsEditor } from '../../hooks/useStatsEditor'
import { AddCardDialog } from './AddCardDialog'

export function EditActions() {
  const t = useT()
  const run = useRun()
  const phone = usePhone()
  const { custom, compacted, setEditing } = useStatsEditor()
  const [adding, setAdding] = useState(false)
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
        <Plus />
        {t('stats.addCard')}
      </Button>
      {!phone && (
        <Button
          size="sm"
          variant="outline"
          disabled={!compacted}
          onClick={() => compacted && run('stats.layout.arrange', { statsCardIds: [...compacted] })}
        >
          <FoldVertical />
          {t('stats.compactPage')}
        </Button>
      )}
      <Button
        size="sm"
        variant="outline"
        disabled={!custom}
        onClick={() => run('stats.layout.reset')}
      >
        <RotateCcw />
        {t('stats.resetPage')}
      </Button>
      <Button size="sm" onClick={() => setEditing(false)}>
        {t('stats.doneEditing')}
      </Button>
      {adding && <AddCardDialog onClose={() => setAdding(false)} />}
    </>
  )
}
