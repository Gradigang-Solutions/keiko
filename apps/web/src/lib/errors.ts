import type { MessageKey } from '@keiko/i18n'
import { toast } from '@keiko/ui-web/components/sonner'

/** Tells the user a command failed; logs the error. */
export function reportFailure(t: (key: MessageKey) => string, error: unknown) {
  console.error(error)
  toast.error(t('error.failed'))
}
