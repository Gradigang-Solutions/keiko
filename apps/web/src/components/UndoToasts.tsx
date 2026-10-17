import type { MessageKey } from '@keiko/i18n'
import { toast } from '@keiko/ui-web/components/sonner'
import { useEffect } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useT } from '@/lib/language'
import { onUndoNotice } from '@/lib/undoNotice'

/**
 * Says what an undo took back ("Undone: Move cards"), with Redo, and what a redo did again, with
 * Undo: one toast at a time, the next replacing it. Renders nothing.
 */
export function UndoToasts() {
  const t = useT()
  const { bus } = useDevice()
  useEffect(
    () =>
      onUndoNotice(({ kind, commandId }) => {
        const key = `command.${commandId}` as MessageKey
        const title = t(key) === key ? commandId : t(key)
        const undone = kind === 'undo'
        toast(t(undone ? 'undo.undone' : 'undo.redone', { what: title }), {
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
    [bus, t],
  )
  return null
}
