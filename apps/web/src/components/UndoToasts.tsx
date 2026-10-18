import type { MessageKey } from '@keiko/i18n'
import { toast } from '@keiko/ui-web/components/sonner'
import { useEffect } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { onUndoNotice } from '@/lib/undoNotice'

/**
 * Says what an undo took back ("Undone: Move cards"), with Redo, and what a redo did again, with
 * Undo: one toast at a time, the next replacing it. An undo of a step made too long ago isn't
 * done: the toast names it, how long ago, and opens Settings → History, where it can be undone;
 * a step changed since (on another device) can't be, and the toast says so. Renders nothing.
 */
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
            action: {
              label: t('undo.history'),
              onClick: () =>
                void bus.execute('nav.settings.open', { section: 'history' }).catch(console.error),
            },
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
