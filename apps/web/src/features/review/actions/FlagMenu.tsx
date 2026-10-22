import type { FlagColor } from '@keiko/core'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@keiko/ui-web/components/dropdown-menu'
import { Flag } from 'lucide-react'
import { useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { useQuery } from '@/lib/read/useQuery'
import { flagDots } from '@/components/flags'
import { IconButton } from '@/components/buttons/IconButton'
import { useReviewStep } from '../session/reviewUndo'
import { FlagItems, keepKeysOnCard } from './FlagItems'

export function FlagMenu({ cardId }: { cardId: string }) {
  const t = useT()
  const run = useRun()
  const step = useReviewStep()
  const flag = useQuery('card.list', { cardIds: [cardId] })?.[0]?.flag ?? null
  const set = (value: FlagColor | null) =>
    run('card.flag', { cardIds: [cardId], flag: value }, step)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton label={t('review.flagCard')} className="ms-auto">
          <Flag style={flag ? { color: flagDots[flag], fill: flagDots[flag] } : undefined} />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" onCloseAutoFocus={keepKeysOnCard}>
        <FlagItems current={flag} onSet={set} />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
