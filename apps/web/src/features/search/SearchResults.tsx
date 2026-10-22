import { Kbd } from '@keiko/ui-web/components/kbd'
import { cn } from '@keiko/ui-web/lib/utils'
import { CornerDownLeft } from 'lucide-react'
import type { RefObject } from 'react'
import { useT } from '@/lib/i18n/useT'
import { IconTile } from '@/components/controls/IconTile'
import { EmptyNote } from '@/components/feedback/EmptyNote'
import { LauncherHeading } from '@/components/launcher/LauncherHeading'
import { LauncherOption } from '@/components/launcher/LauncherOption'
import { groupTitles, type Row } from './rows/row'

/** The grouped result list, or a note when there's nothing to show. */
export function SearchResults({
  rows,
  active,
  onActive,
  list,
  searched,
  query,
  phone,
}: {
  rows: Row[]
  active: number
  onActive: (index: number) => void
  list: RefObject<HTMLDivElement | null>
  /** Whether results came for the words typed; false before typing. */
  searched: boolean | null
  query: string
  phone: boolean
}) {
  const t = useT()
  return (
    <div
      ref={list}
      role="listbox"
      aria-label={t('search.title')}
      className="min-h-0 flex-1 overflow-y-auto px-2 pb-2"
    >
      {rows.map((row, i) => {
        const heading = i === 0 || rows[i - 1]!.group !== row.group
        return (
          <div key={row.key}>
            {heading && <LauncherHeading>{t(groupTitles[row.group])}</LauncherHeading>}
            <LauncherOption active={i === active} onHover={() => onActive(i)} onClick={row.open}>
              <IconTile icon={row.icon} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span
                  dir="auto"
                  className={cn('truncate text-body text-ink-1', row.mono && 'font-mono text-body')}
                >
                  {row.title}
                </span>
                {row.detail && (
                  <span dir="auto" className="truncate text-ui text-ink-4">
                    {row.detail}
                  </span>
                )}
              </span>
              {row.end}
              {i === active && !phone && (
                <span className="flex items-center gap-1.5 text-meta text-ink-3">
                  {t('search.open')}
                  <Kbd>
                    <CornerDownLeft className="size-3" />
                  </Kbd>
                </span>
              )}
            </LauncherOption>
          </div>
        )
      })}
      {searched === true && rows.length === 0 && (
        <EmptyNote space="roomy" className="px-3">
          {t('search.nothing', { query })}
        </EmptyNote>
      )}
      {searched === null && rows.length === 0 && (
        <EmptyNote space="roomy" className="px-3">
          {t('search.hint')}
        </EmptyNote>
      )}
    </div>
  )
}
