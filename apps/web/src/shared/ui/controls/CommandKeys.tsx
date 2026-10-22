import type { CommandId } from '@keiko/commands'
import type { KbdTone } from '@keiko/ui-web/components/kbd'
import { Shortcut } from '@keiko/ui-web/components/shortcut'
import { useCommandKeys } from '@/shared/hooks/keys/useShortcuts'

export function CommandKeys({
  id,
  tone,
  className,
}: {
  id: CommandId
  tone?: KbdTone
  className?: string
}) {
  const keys = useCommandKeys(id)
  return keys ? (
    <Shortcut keys={keys} {...(tone ? { tone } : {})} {...(className ? { className } : {})} />
  ) : null
}
