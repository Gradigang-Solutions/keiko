import { CommandError } from '@keiko/commands'
import type { MessageKey } from '@keiko/i18n'
import { toast } from '@keiko/ui-web/components/sonner'

/** Tells the user a command failed, by its error code; logs what it wasn't made for. */
export function reportFailure(t: (key: MessageKey) => string, error: unknown) {
  if (error instanceof CommandError && error.code === 'syncLocked') {
    toast(t('error.syncLocked'))
    return
  }
  console.error(error)
  toast.error(t('error.failed'))
}
