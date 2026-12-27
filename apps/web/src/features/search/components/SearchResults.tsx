import { Kbd } from '@keiko/ui-web/components/kbd'
import { cn } from '@keiko/ui-web/lib/utils'
import { CornerDownLeft } from 'lucide-react'
import type { RefObject } from 'react'
import { useT } from '@/shared/hooks/i18n/useT'
import { optionId } from '@/shared/lib/launcherKeys'
import { IconTile } from '@/shared/ui/controls/IconTile'
import { EmptyNote } from '@/shared/ui/feedback/EmptyNote'
import { LauncherHeading } from '@/shared/ui/launcher/LauncherHeading'
import { LauncherOption } from '@/shared/ui/launcher/LauncherOption'
import { groupTitles, SEARCH_LIST, type Row } from '../lib/row'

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
  searched: boolean | null
  query: string
  phone: boolean
}) {
  const t = useT()
  return (
    <div
      ref={list}
      id={SEARCH_LIST}
      role="listbox"
      aria-label={t('search.title')}
      className="min-h-0 flex-1 overflow-y-auto px-2 pb-2"
    >
      {rows.map((row, i) => {
        const heading = i === 0 || rows[i - 1]!.group !== row.group
        return (
          <div key={row.key}>
            {heading && <LauncherHeading>{t(groupTitles[row.group])}</LauncherHeading>}
            <LauncherOption
              id={optionId(SEARCH_LIST, i)}
              active={i === active}
              onHover={() => onActive(i)}
              onClick={row.open}
            >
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
