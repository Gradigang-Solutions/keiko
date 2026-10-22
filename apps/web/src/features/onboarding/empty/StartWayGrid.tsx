import { cn } from '@keiko/ui-web/lib/utils'
import { IconTile } from '@/components/controls/IconTile'
import { OptionText } from '@/components/forms/OptionText'
import { PanelGrid } from '@/components/panel/PanelGrid'
import { OpeningLibrary } from '../OpeningLibrary'
import { useStartWays } from './useStartWays'

/** The ways to start an empty library, as tiles on wide screens. */
export function StartWayGrid() {
  const { ways, opener } = useStartWays()
  return (
    <>
      <OpeningLibrary opener={opener} />
      <PanelGrid cols={3} at="sm" gap={3}>
        {ways.map((way) => (
          <button
            key={way.key}
            type="button"
            className={cn(
              'flex flex-col gap-2.5 rounded-xl border p-5 text-start',
              way.main ? 'border-brand/40 bg-brand-soft' : 'border-line bg-surface hover:bg-pane',
            )}
            onClick={way.run}
          >
            <IconTile
              icon={<way.icon className="size-4" />}
              size="md"
              tone={way.main ? 'brand' : 'muted'}
            />
            <OptionText size="md" title={way.title} body={way.body} />
          </button>
        ))}
      </PanelGrid>
    </>
  )
}
