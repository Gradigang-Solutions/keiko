import { Button } from '@keiko/ui-web/components/button'
import { ChevronLeft, ChevronRight, Shuffle } from 'lucide-react'
import type { ReactNode } from 'react'
import { useT } from '@/lib/i18n/useT'
import { CardPicker, type PreviewListCard } from './CardPicker'

/** The card picker, then previous, next and shuffle through the type's cards. */
export function PreviewNav({
  base,
  current,
  at,
  notes,
  onAt,
}: {
  base: { noteTypeId: string; slot?: string }
  current: PreviewListCard | undefined
  at: number
  notes: number
  onAt: (index: number) => void
}) {
  const t = useT()
  const here = current?.index ?? at
  const step = (by: number) => onAt(by < 0 ? (here === 0 ? notes - 1 : here - 1) : here + 1)
  const shuffle = () => {
    if (notes < 2) return
    let next = here
    while (next === here) next = Math.floor(Math.random() * notes)
    onAt(next)
  }
  return (
    <div className="flex gap-1.5 px-4 pt-3">
      <CardPicker base={base} current={current} onPick={onAt} />
      <NavButton label={t('noteTypes.previous')} onClick={() => step(-1)}>
        <ChevronLeft className="rtl:-scale-x-100" />
      </NavButton>
      <NavButton label={t('noteTypes.next')} onClick={() => step(1)}>
        <ChevronRight className="rtl:-scale-x-100" />
      </NavButton>
      <NavButton label={t('noteTypes.shuffle')} onClick={shuffle}>
        <Shuffle />
      </NavButton>
    </div>
  )
}

function NavButton({
  label,
  onClick,
  children,
}: {
  label: string
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Button variant="outline" size="icon" className="size-10" aria-label={label} onClick={onClick}>
      {children}
    </Button>
  )
}
