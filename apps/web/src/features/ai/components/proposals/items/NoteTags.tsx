import { ListRow } from '@/shared/ui/rows/ListRow'
import { questionOf } from '@/shared/lib/questionOf'
import type { ItemImpact } from '../../../lib/types'

const FIRST = 5

export function NoteTags({ item }: { item: ItemImpact }) {
  return (
    <ul className="border-t border-line-soft">
      {item.notes.lines.slice(0, FIRST).map((line) => (
        <ListRow
          as="li"
          key={line.noteId}
          className="flex flex-wrap items-baseline gap-2 px-4 py-2"
        >
          <span dir="auto" className="me-2 font-serif text-lead text-ink-1">
            {questionOf({ id: line.noteId, front: line.front }) || '-'}
          </span>
          {line.added.map((tag) => (
            <span
              key={`+${tag}`}
              dir="auto"
              className="rounded bg-green/12 px-1.5 font-mono text-meta text-green"
            >
              + {tag}
            </span>
          ))}
          {line.removed.map((tag) => (
            <span
              key={`-${tag}`}
              dir="auto"
              className="rounded bg-red/10 px-1.5 font-mono text-meta text-red line-through"
            >
              {tag}
            </span>
          ))}
        </ListRow>
      ))}
    </ul>
  )
}
