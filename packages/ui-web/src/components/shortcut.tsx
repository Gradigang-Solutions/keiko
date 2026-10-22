import { ArrowBigUp, ChevronUp, Command, Option } from 'lucide-react'
import { useDirection } from '@keiko/ui-web/components/direction'
import { Kbd, type KbdTone } from '@keiko/ui-web/components/kbd'
import { cn } from '../lib/utils'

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

/** Bindings are written for left to right ("ArrowLeft" is previous); right to left, the other key means the same. */
export function physicalKeys(keys: string, direction: 'ltr' | 'rtl'): string {
  if (direction === 'ltr') return keys
  return keys.replace(/Arrow(Left|Right)/, (_, side: string) =>
    side === 'Left' ? 'ArrowRight' : 'ArrowLeft',
  )
}

export function Shortcut({
  keys,
  tone,
  className,
}: {
  keys: string
  tone?: KbdTone
  className?: string
}) {
  const parts = physicalKeys(keys, useDirection() ?? 'ltr').split('+')
  return (
    // Key combinations read left to right in every language, as phone numbers do.
    <Kbd
      dir="ltr"
      aria-label={parts.map((p) => spoken[p] ?? p).join(' ')}
      {...(tone ? { tone } : {})}
      className={cn(className)}
    >
      {parts.map((part, i) => (
        <Part key={i} part={part} />
      ))}
    </Kbd>
  )
}
