import type { MessageKey } from '@keiko/i18n'
import { useCallback } from 'react'
import { useIntl } from 'react-intl'

export function useT(): (key: MessageKey, values?: Record<string, string | number>) => string {
  const intl = useIntl()
  return useCallback(
    (key: MessageKey, values?: Record<string, string | number>) =>
      intl.formatMessage({ id: key }, values),
    [intl],
  )
}
