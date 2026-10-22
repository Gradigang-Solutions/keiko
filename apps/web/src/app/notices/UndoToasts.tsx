import { toast } from '@keiko/ui-web/components/sonner'
import { useEffect } from 'react'
import { useDevice } from '@/shared/lib/device/DeviceContext'
import { useRun } from '@/shared/lib/device/errors'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useCommandTitle } from '@/shared/hooks/i18n/useCommandTitle'
import { onUndoNotice } from '@/shared/lib/device/undoNotice'

export function UndoToasts() {
  const t = useT()
  const format = useFormat()
  const { bus } = useDevice()
  const run = useRun()
  const commandTitle = useCommandTitle()
  useEffect(
    () =>
      onUndoNotice(({ kind, status, commandId, at }) => {
        const what = commandTitle(commandId)
        const undone = kind === 'undo'
        if (status === 'old') {
          toast(t('undo.old', { what, when: format.ago(at ?? 0, Date.now()) }), {
            id: 'undo',
            description: t('undo.oldBody'),
          })
          return
        }
        if (status === 'changed') {
          toast(t(undone ? 'undo.changed' : 'undo.redoChanged', { what }), {
            id: 'undo',
            description: t('undo.changedBody'),
          })
          return
        }
        toast(t(undone ? 'undo.undone' : 'undo.redone', { what }), {
          id: 'undo',
          action: {
            label: t(undone ? 'undo.redo' : 'undo.undo'),
            onClick: () => run(undone ? 'app.redo' : 'app.undo'),
          },
        })
      }),
    [bus, run, t, format, commandTitle],
  )
  return null
}
