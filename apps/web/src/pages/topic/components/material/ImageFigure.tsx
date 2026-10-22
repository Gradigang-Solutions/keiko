import { useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { useFileUrl } from '@/features/material'
import { MaterialMenu } from './MaterialMenu'
import type { MaterialItem } from '@/features/material'
import { Panel } from '@/shared/ui/panel/Panel'

export function ImageFigure({ item }: { item: MaterialItem }) {
  const t = useT()
  const run = useRun()
  const url = useFileUrl(item.blobId)
  return (
    <Panel as="figure" clip="hidden" className="flex w-[260px] max-w-full flex-col">
      <button
        type="button"
        className="flex h-[150px] items-center justify-center bg-pane"
        onClick={() => run('nav.material.open', { materialId: item.id })}
      >
        {url ? (
          <img src={url} alt={item.title} className="size-full object-cover" />
        ) : (
          <span className="text-meta text-ink-4">
            {url === null ? t('material.unavailable') : '…'}
          </span>
        )}
      </button>
      <figcaption className="flex items-center gap-2 px-3 py-2">
        <span dir="auto" className="min-w-0 flex-1 truncate text-ui text-ink-2">
          {item.title}
        </span>
        <MaterialMenu item={item} />
      </figcaption>
    </Panel>
  )
}
