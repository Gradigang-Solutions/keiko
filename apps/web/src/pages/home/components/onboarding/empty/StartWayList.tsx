import { IconTile } from '@/shared/ui/controls/IconTile'
import { Panel } from '@/shared/ui/panel/Panel'
import { ItemRow } from '@/shared/ui/rows/ItemRow'
import { ListRow } from '@/shared/ui/rows/ListRow'
import { OpeningLibrary } from '@/features/onboarding'
import { useStartWays } from '../../../hooks/useStartWays'

export function StartWayList() {
  const { ways, opener } = useStartWays()
  return (
    <>
      <OpeningLibrary opener={opener} />
      <Panel as="ul" clip="hidden">
        {ways.map((way) => (
          <ListRow as="li" key={way.key}>
            <ItemRow
              icon={
                <IconTile
                  icon={<way.icon className="size-4" />}
                  size="md"
                  tone={way.main ? 'brand' : 'muted'}
                />
              }
              title={way.title}
              meta={way.body}
              chevron
              onClick={way.run}
            />
          </ListRow>
        ))}
      </Panel>
    </>
  )
}
