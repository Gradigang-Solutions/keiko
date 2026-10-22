import { type FlagColor, flagColors } from '@keiko/core'
import { DropdownMenuItem, DropdownMenuSeparator } from '@keiko/ui-web/components/dropdown-menu'
import { useT } from '@/shared/hooks/i18n/useT'
import { flagDots } from '@/features/review'
import { ColorDot } from '@/shared/ui/controls/ColorDot'

/** A closed menu leaves focus on the page, so Space shows the answer instead of reopening it. */
export const keepKeysOnCard = (event: Event) => event.preventDefault()

export function FlagItems({
  current,
  onSet,
}: {
  current: FlagColor | null
  onSet: (flag: FlagColor | null) => void
}) {
  const t = useT()
  return (
    <>
      {flagColors.map((color) => (
        <DropdownMenuItem key={color} onSelect={() => onSet(color)}>
          <ColorDot color={flagDots[color]} />
          {t(`flag.${color}`)}
        </DropdownMenuItem>
      ))}
      {current && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => onSet(null)}>{t('review.unflag')}</DropdownMenuItem>
        </>
      )}
    </>
  )
}
