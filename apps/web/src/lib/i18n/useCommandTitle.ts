import type { MessageKey } from '@keiko/i18n'
import { useCallback } from 'react'
import { useT } from '@/lib/language'

/** A command's title in the interface's language, else `fallback` (its English title or id). */
export function useCommandTitle() {
  const t = useT()
  return useCallback(
    (commandId: string, fallback: string = commandId) => {
      const key = `command.${commandId}` as MessageKey
      const title = t(key)
      return title === key ? fallback : title
    },
    [t],
  )
}
