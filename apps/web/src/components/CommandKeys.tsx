import type { CommandId } from '@keiko/commands'
import { Shortcut } from '@keiko/ui-web/components/shortcut'
import { useCommandKeys } from '@/lib/shortcuts'

/**
 * A command's shortcut hint, as it's bound now (the user may have changed it): nothing when it
 * has none.
 */
export function CommandKeys({ id, className }: { id: CommandId; className?: string }) {
  const keys = useCommandKeys(id)
  return keys ? <Shortcut keys={keys} {...(className ? { className } : {})} /> : null
}
