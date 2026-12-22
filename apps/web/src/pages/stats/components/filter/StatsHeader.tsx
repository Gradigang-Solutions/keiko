import { statsCardSpecs, statsRanges, type StatsCard, type StatsRange } from '@keiko/commands'
import { cn } from '@keiko/ui-web/lib/utils'
import { Download, LayoutDashboard } from 'lucide-react'
import { useAskAi } from '@/features/ai'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure, useRun } from '@/shared/hooks/device/useRun'
import { saveFile } from '@/shared/lib/saveFile'
import { useT } from '@/shared/hooks/i18n/useT'
import { usePhone } from '@/shared/hooks/usePhone'
import { saveView } from '@/shared/lib/screen/views'
import { AskAiButton } from '@/features/ai'
import { IconButton } from '@/shared/ui/buttons/IconButton'
import { PageHeader } from '@/shared/ui/page/PageHeader'
import { PhoneBar } from '@/shared/ui/PhoneBar'
import { useStatsEditor } from '../../hooks/useStatsEditor'
import { EditActions } from '../edit/EditActions'
import { ScopeSelects } from './ScopeSelects'
import { useStatsFilter } from '@/features/stats'

export function StatsHeader() {
  const t = useT()
  const phone = usePhone()
  const { bus, exports } = useDevice()
  const askAi = useAskAi()
  const run = useRun()
  const { range, scope } = useStatsFilter()
  const { cards, editing, setEditing } = useStatsEditor()
  const shown = { range: follows(cards, 'range'), scope: follows(cards, 'scope') }
  const params = {
    range: shown.range ? range : ('all' as const),
    scope: {
      ...(shown.scope && scope.deckId ? { deckId: scope.deckId } : {}),
      ...(shown.scope && scope.topicId ? { topicId: scope.topicId } : {}),
    },
  }
  const exportLog = async () => {
    try {
      await saveFile(exports, await bus.execute('stats.export', params))
    } catch (error) {
      reportFailure(t, error)
    }
  }
  const editButton = (
    <IconButton label={t('stats.editPage')} tone="normal" onClick={() => setEditing(true)}>
      <LayoutDashboard />
    </IconButton>
  )
  return (
    <>
      {phone && (
        <PhoneBar
          fullscreen
          title={t('screen.stats')}
          back={{ label: t('shell.more'), onBack: () => run('nav.more.open') }}
          {...(editing ? {} : { actions: editButton })}
        />
      )}
      <PageHeader
        actions={
          editing ? (
            <EditActions />
          ) : (
            <>
              {shown.scope && <ScopeSelects />}
              {shown.range && <RangeControl range={range} />}
              {askAi && (
                <AskAiButton
                  className="max-sm:w-full"
                  onClick={() => askAi.explainStats(params.range, params.scope)}
                >
                  {t('stats.explain')}
                </AskAiButton>
              )}
              {!phone && (
                <IconButton
                  label={t('stats.exportLog')}
                  tone="normal"
                  onClick={() => void exportLog()}
                >
                  <Download />
                </IconButton>
              )}
              {!phone && editButton}
            </>
          )
        }
      />
    </>
  )
}

const follows = (cards: readonly StatsCard[] | undefined, filter: 'range' | 'scope') =>
  !cards ||
  cards.some((card) => !card[filter] && statsCardSpecs[card.kind].options.includes(filter))

function RangeControl({ range }: { range: StatsRange }) {
  const t = useT()
  return (
    <div
      role="radiogroup"
      aria-label={t('stats.rangeLabel')}
      className="flex rounded-lg bg-pane p-0.5 max-sm:w-full"
    >
      {statsRanges.map((r) => (
        <button
          key={r}
          type="button"
          role="radio"
          aria-checked={range === r}
          className={cn(
            'h-7 rounded-md px-3 text-ui font-medium text-ink-3 max-sm:flex-1',
            range === r && 'bg-surface text-ink-1 shadow-xs',
          )}
          onClick={() => saveView('stats.range', r)}
        >
          {t(`stats.short.${r}`)}
        </button>
      ))}
    </div>
  )
}
