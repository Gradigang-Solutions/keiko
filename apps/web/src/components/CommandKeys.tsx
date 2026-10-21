import type { CommandId } from '@keiko/commands'
import { Shortcut } from '@keiko/ui-web/components/shortcut'
import { useCommandKeys } from '@/lib/shortcuts'

export function CommandKeys({ id, className }: { id: CommandId; className?: string }) {
  const keys = useCommandKeys(id)
  return keys ? <Shortcut keys={keys} {...(className ? { className } : {})} /> : null
}
