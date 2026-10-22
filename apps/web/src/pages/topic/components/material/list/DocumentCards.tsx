import { Panel } from '@/shared/ui/panel/Panel'
import { MaterialIcon } from '@/shared/ui/topics/MaterialIcon'
import { useRun } from '@/shared/lib/device/errors'
import { useT } from '@/shared/hooks/i18n/useT'
import { MaterialMenu } from './MaterialMenu'
import type { MaterialItem } from '@/features/material'

export function DocumentCards({ items }: { items: readonly MaterialItem[] }) {
  const t = useT()
  const run = useRun()
  return (
    <>
      {items.map((item) => (
        <Panel
          key={item.id}
          pad="compact"
          className="flex-[1_1_240px] flex-row items-start sm:max-w-xs"
        >
          <button
            type="button"
            className="flex min-w-0 flex-1 items-start gap-3 text-start"
            onClick={() => run('nav.material.open', { materialId: item.id })}
          >
            <span className="flex h-[72px] w-[56px] shrink-0 items-center justify-center rounded-md border border-line bg-paper text-ink-4">
              <MaterialIcon kind={item.kind} className="size-5" />
            </span>
            <span className="flex min-w-0 flex-col gap-1">
              <span dir="auto" className="line-clamp-2 text-body font-medium text-ink-1">
                {item.title}
              </span>
              <span className="text-meta text-ink-4">
                {item.kind === 'note'
                  ? t(item.drafted ? 'material.drafted' : 'material.note')
                  : t('material.pdfHighlights', { count: item.highlights })}
              </span>
            </span>
          </button>
          <MaterialMenu item={item} />
        </Panel>
      ))}
    </>
  )
}
