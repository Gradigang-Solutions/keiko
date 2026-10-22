import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { IconButton } from '@/shared/ui/buttons/IconButton'
import { FilterField } from '@/shared/ui/forms/FilterField'
import { useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import type { DocumentSearch, Found } from '../../hooks/document/useDocumentSearch'

export function DocumentSearchBar({
  search,
  read,
  input,
  find,
  step,
}: DocumentSearch & { search: Found }) {
  const t = useT()
  const run = useRun()
  return (
    <FilterField
      frame="bar"
      size="lg"
      inputRef={input}
      autoFocus
      value={search.text}
      label={t('doc.search')}
      placeholder={t('doc.searchPlaceholder')}
      onChange={find}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          step(event.shiftKey ? -1 : 1)
        } else if (event.key === 'Escape') {
          run('ui.doc.search.set', { open: false })
        }
      }}
      end={
        <>
          <span className="font-mono text-meta text-ink-4">
            {search.text.trim()
              ? read
                ? t('doc.matches', {
                    at: search.matches.length ? search.at + 1 : 0,
                    count: search.matches.length,
                  })
                : '…'
              : ''}
          </span>
          <IconButton inkOnHover label={t('doc.previousMatch')} onClick={() => step(-1)}>
            <ChevronLeft className="rtl:-scale-x-100" />
          </IconButton>
          <IconButton inkOnHover label={t('doc.nextMatch')} onClick={() => step(1)}>
            <ChevronRight className="rtl:-scale-x-100" />
          </IconButton>
          <IconButton
            inkOnHover
            label={t('doc.closeSearch')}
            onClick={() => run('ui.doc.search.set', { open: false })}
          >
            <X />
          </IconButton>
        </>
      }
    />
  )
}
