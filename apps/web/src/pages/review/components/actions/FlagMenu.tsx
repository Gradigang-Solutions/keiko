import type { FlagColor } from '@keiko/core'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@keiko/ui-web/components/dropdown-menu'
import { Flag } from 'lucide-react'
import { useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { useQuery } from '@/shared/hooks/read/useQuery'
import { flagDots } from '@/features/review'
import { IconButton } from '@/shared/ui/buttons/IconButton'
import { useReviewStep } from '../../hooks/useReviewStep'
import { keepKeysOnCard } from '../../lib/keepKeysOnCard'
import { FlagItems } from './FlagItems'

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
