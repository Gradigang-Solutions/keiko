import { statsCardKinds, statsCardSpecs, type StatsCardKind } from '@keiko/commands'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import {
  CalendarDays,
  CalendarClock,
  ChartColumn,
  ChartLine,
  Clock,
  Flame,
  Hash,
  Layers,
  ListChecks,
  MoveHorizontal,
  Sprout,
  Sunrise,
  Tags,
  TrendingDown,
  type LucideIcon,
} from 'lucide-react'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { useStatsEditor } from '../../hooks/useStatsEditor'
import { firstGap } from '../../lib/cardCompact'

const icons: Record<StatsCardKind, LucideIcon> = {
  figures: Hash,
  history: CalendarDays,
  reviews: ChartColumn,
  retention: ChartLine,
  time: Clock,
  forecast: CalendarClock,
  answers: ListChecks,
  hours: Sunrise,
  stages: Sprout,
  intervals: MoveHorizontal,
  decks: Layers,
  topics: Tags,
  weakestTopics: TrendingDown,
  hardestCards: Flame,
}

export function AddCardDialog({ onClose }: { onClose: () => void }) {
  const t = useT()
  const { bus } = useDevice()
  const { layout, setAdded } = useStatsEditor()
  const add = async (kind: StatsCardKind) => {
    const { width, height } = statsCardSpecs[kind]
    const beforeId =
      layout.current && firstGap(layout.current, { columns: width.start, rows: height.start })
    onClose()
    try {
      const added = await bus.execute('stats.card.add', { kind, ...(beforeId ? { beforeId } : {}) })
      setAdded(added.statsCardId)
    } catch (error) {
      reportFailure(t, error)
    }
  }
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-form">
        <DialogHeader>
          <DialogTitle>{t('stats.addCard')}</DialogTitle>
          <DialogDescription>{t('stats.addCardBody')}</DialogDescription>
        </DialogHeader>
        <ul className="grid gap-2 sm:grid-cols-2">
          {statsCardKinds.map((kind) => {
            const Icon = icons[kind]
            return (
              <li key={kind}>
                <button
                  type="button"
                  className="flex h-full w-full items-start gap-3 rounded-lg border border-line p-3 text-start transition-colors hover:bg-pane"
                  onClick={() => void add(kind)}
                >
                  <Icon className="mt-0.5 size-4 shrink-0 text-ink-3" />
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="text-body font-medium">{t(`stats.kind.${kind}`)}</span>
                    <span className="text-ui text-ink-4">{t(`stats.about.${kind}`)}</span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </DialogContent>
    </Dialog>
  )
}
