import { IconTile } from '@/components/controls/IconTile'
import { Panel } from '@/components/panel/Panel'
import { ItemRow } from '@/components/rows/ItemRow'
import { ListRow } from '@/components/rows/ListRow'
import { OpeningLibrary } from '../OpeningLibrary'
import { useStartWays } from './useStartWays'

/** The ways to start an empty library, as a list on phone. */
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
