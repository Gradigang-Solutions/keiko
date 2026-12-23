import type { StatsCard } from '@keiko/commands'
import { useMemo, useState, type ReactNode } from 'react'
import { StatsFilterContext, useStatsFilter } from '@/features/stats'
import { useT } from '@/shared/hooks/i18n/useT'
import { usePhone } from '@/shared/hooks/usePhone'
import { EmptyNote } from '@/shared/ui/feedback/EmptyNote'
import type { CardScope } from '../../hooks/useCardScopes'
import { StatsCardContext } from '../../hooks/useStatsCard'
import { pixelsOf, rowsOf } from '../../lib/cardSize'
import { StatsPanel } from '../panels/StatsPanel'
import { StatsCardBody } from './StatsCardBody'

const charts = new Set(['reviews', 'retention', 'time', 'forecast', 'hours', 'intervals'])

export function ShownStatsCard({
  card,
  scope: { caption, gone },
  children,
}: {
  card: StatsCard
  scope: CardScope
  children: (body: ReactNode, rows: number) => ReactNode
}) {
  const t = useT()
  const phone = usePhone()
  const page = useStatsFilter()
  const [content, setContent] = useState<number | null>(null)
  const filter = useMemo(
    () => ({ ...page, range: card.range ?? page.range, scope: card.scope ?? page.scope }),
    [page, card.range, card.scope],
  )
  const shownCard = useMemo(
    () => ({ card, caption, pixels: pixelsOf(card.height), onContent: setContent }),
    [card, caption],
  )
  const body = (
    <StatsFilterContext.Provider value={filter}>
      <StatsCardContext.Provider value={shownCard}>
        {gone ? (
          <StatsPanel title={t(`stats.kind.${card.kind}`)}>
            <EmptyNote>{t('stats.scopeGone')}</EmptyNote>
          </StatsPanel>
        ) : (
          <StatsCardBody card={card} />
        )}
      </StatsCardContext.Provider>
    </StatsFilterContext.Provider>
  )
  const shown =
    phone && charts.has(card.kind) ? (
      <div className="flex flex-col *:flex-1" style={{ height: shownCard.pixels }}>
        {body}
      </div>
    ) : (
      body
    )
  return children(shown, rowsOf(card, content))
}
