import { EmptyNote } from '@/components/feedback/EmptyNote'
import { Panel } from '@/components/panel/Panel'
import { TopicRow } from '@/components/topics/TopicRow'

export interface TopicRowEntry {
  id: string
  name: string
  dot?: string
  detail: string
  mastery: number
  onOpen: () => void
}

/** A panel of topic rows on phone, or a note when there are none. */
export function TopicRows({ rows, empty }: { rows: TopicRowEntry[]; empty: string }) {
  if (rows.length === 0) return <EmptyNote>{empty}</EmptyNote>
  return (
    <Panel as="ul" clip="hidden">
      {rows.map((row) => (
        <TopicRow
          key={row.id}
          name={row.name}
          detail={row.detail}
          {...(row.dot ? { dot: row.dot } : {})}
          mastery={row.mastery}
          onOpen={row.onOpen}
        />
      ))}
    </Panel>
  )
}
