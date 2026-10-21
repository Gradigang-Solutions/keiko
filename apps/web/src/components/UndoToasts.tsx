import type { MessageKey } from '@keiko/i18n'
import { toast } from '@keiko/ui-web/components/sonner'
import { useEffect } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { onUndoNotice } from '@/lib/undoNotice'

export function UndoToasts() {
  const t = useT()
  const format = useFormat()
  const { bus } = useDevice()
  useEffect(
    () =>
      onUndoNotice(({ kind, status, commandId, at }) => {
        const key = `command.${commandId}` as MessageKey
        const what = t(key) === key ? commandId : t(key)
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
            onClick: () =>
              void bus
                .execute(undone ? 'app.redo' : 'app.undo')
                .catch((error: unknown) => reportFailure(t, error)),
          },
        })
      }),
    [bus, t, format],
  )
  return null
}
