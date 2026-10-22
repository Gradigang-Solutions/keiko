import { withoutQueryTerm } from '@keiko/core'
import { Button } from '@keiko/ui-web/components/button'
import { useRun } from '@/shared/lib/device/errors'
import { useT } from '@/shared/hooks/i18n/useT'
import { useQuery } from '@/shared/hooks/read/useQuery'
import { EmptyState } from '@/shared/ui/feedback/EmptyState'
import { useBrowse } from '../../hooks/state/useBrowse'
import { filtersOf } from '../../lib/filters'

export function NoResults() {
  const t = useT()
  const run = useRun()
  const { query, setQuery } = useBrowse()
  const last = filtersOf(query).at(-1)
  const without = useQuery(
    'card.count',
    last ? { query: withoutQueryTerm(query, last.text) } : null,
  )
  return (
    <EmptyState
      title={query.trim() ? t('browse.noMatch') : t('browse.noCards')}
      {...(last && without !== undefined && without > 0
        ? { body: t('browse.withoutFilter', { count: without, filter: last.text }) }
        : {})}
      actions={
        query.trim() ? (
          <>
            <Button variant="outline" onClick={() => setQuery('')}>
              {t('browse.clearFilters')}
            </Button>
            {last && (
              <Button
                variant="outline"
                onClick={() => setQuery(withoutQueryTerm(query, last.text))}
              >
                {t('browse.removeFilter', { filter: last.text })}
              </Button>
            )}
          </>
        ) : (
          <Button onClick={() => run('ui.newCard.open')}>{t('shell.newCard')}</Button>
        )
      }
    />
  )
}
