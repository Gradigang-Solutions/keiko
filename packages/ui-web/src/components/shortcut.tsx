import { ArrowBigUp, ChevronUp, Command, Option } from 'lucide-react'
import { useDirection } from '@keiko/ui-web/components/direction'
import { Kbd } from '@keiko/ui-web/components/kbd'
import { cn } from 'cn'

/** Whether `Mod` is ⌘ (Apple platforms) rather than Ctrl. */
export const isApple =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

const named: Record<string, string> = {
  Escape: 'Esc',
  Enter: '↵',
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
  Space: 'Space',
}

/** How one part of a combination shows: an icon for Apple's modifiers, text otherwise. */
function Part({ part }: { part: string }) {
  if (isApple) {
    if (part === 'Mod') return <Command aria-hidden />
    if (part === 'Shift') return <ArrowBigUp aria-hidden />
    if (part === 'Alt') return <Option aria-hidden />
    if (part === 'Ctrl') return <ChevronUp aria-hidden />
  }
  if (part === 'Mod') return <>Ctrl</>
  return <>{named[part] ?? part}</>
}

const spoken: Record<string, string> = isApple
  ? { Mod: 'Command', Alt: 'Option' }
  : { Mod: 'Control' }

/**
 * A shortcut's arrow keys as pressed: bindings are written for left-to-right ("ArrowLeft" is
 * previous), and right to left the other key means the same (i18n.md).
 */
export function physicalKeys(keys: string, direction: 'ltr' | 'rtl'): string {
  if (direction === 'ltr') return keys
  return keys.replace(/Arrow(Left|Right)/, (_, side: string) =>
    side === 'Left' ? 'ArrowRight' : 'ArrowLeft',
  )
}

/**
 * A command's shortcut (`Mod+Shift+Z`, as `command.list` gives it) as one key hint, the way the
 * design system shows them: modifiers drawn as icons, the same height as the letter.
 */
export function Shortcut({ keys, className }: { keys: string; className?: string }) {
  const parts = physicalKeys(keys, useDirection() ?? 'ltr').split('+')
  return (
    // Key combinations read left to right in every language, as phone numbers do.
    <Kbd
      dir="ltr"
      aria-label={parts.map((p) => spoken[p] ?? p).join(' ')}
      className={cn(className)}
    >
      {parts.map((part, i) => (
        <Part key={i} part={part} />
      ))}
    </Kbd>
  )
}
