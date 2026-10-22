import { ExternalLink } from 'lucide-react'
import { IconTile } from '@/components/controls/IconTile'
import { Panel } from '@/components/panel/Panel'
import { ListRow } from '@/components/rows/ListRow'
import { MaterialIcon } from '@/components/topics/MaterialIcon'
import { MaterialMenu } from './MaterialMenu'
import type { MaterialItem } from './useMaterial'

export function LinkRows({ items }: { items: readonly MaterialItem[] }) {
  return (
    <Panel as="ul" clip="hidden">
      {items.map((item) => {
        const host = item.url ? new URL(item.url).host : ''
        return (
          <ListRow as="li" key={item.id} className="flex items-center gap-3 px-4 py-2.5">
            <IconTile icon={<MaterialIcon kind="link" />} shape="round" />
            <a
              href={item.url ?? undefined}
              target="_blank"
              rel="noreferrer noopener"
              className="flex min-w-0 flex-1 flex-col hover:underline"
            >
              <span dir="auto" className="truncate text-body font-medium">
                {item.title}
              </span>
              <span className="truncate text-meta text-ink-4">{host}</span>
            </a>
            <ExternalLink className="size-3.5 shrink-0 text-ink-4" />
            <MaterialMenu item={item} />
          </ListRow>
        )
      })}
    </Panel>
  )
}
