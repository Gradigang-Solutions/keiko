import { useSearch } from '@tanstack/react-router'
import { Page } from '@/shared/ui/page/Page'
import { BrowseProvider } from './components/BrowseProvider'
import { CardList } from './components/CardList'
import { CardTable } from './components/table/CardTable'
import { ColumnsMenu } from './components/table/ColumnsMenu'
import { DockedEditor } from './components/DockedEditor'
import { FilterBar } from './components/filters/FilterBar'
import { FloatingBulkBar } from './components/bulk/FloatingBulkBar'
import { NoResults } from './components/filters/NoResults'
import { PhoneBulkBar } from './components/bulk/PhoneBulkBar'
import { PhoneEditor } from './components/PhoneEditor'
import { PhoneSearchBar } from './components/filters/PhoneSearchBar'
import { QueryField } from './components/filters/QueryField'
import { SelectButton } from './components/SelectButton'
import { SelectionBar } from './components/SelectionBar'
import { useBrowseLayout } from './hooks/useBrowse'
import { usePhone } from '@/shared/hooks/usePhone'

export function BrowsePage() {
  const search: { q?: string } = useSearch({ strict: false })
  return (
    <BrowseProvider initialQuery={search.q ?? ''}>
      <Browse />
    </BrowseProvider>
  )
}

function Browse() {
  const phone = usePhone()
  const { empty, editorOpen, maximized } = useBrowseLayout()
  return (
    <div className="flex min-h-0 flex-1">
      {!(editorOpen && maximized) && (
        <Page
          width="workspace"
          gap="tight"
          top={phone ? 'bar' : 'tight'}
          bottom="none"
          className="relative"
        >
          {phone ? (
            <>
              <SelectionBar />
              <PhoneSearchBar />
              <FilterBar end={<SelectButton />} adding={false} />
              {empty ? <NoResults /> : <CardList />}
              <PhoneBulkBar />
            </>
          ) : (
            <>
              <QueryField keyHint />
              <FilterBar end={<ColumnsMenu />} />
              {empty ? <NoResults /> : <CardTable />}
              <FloatingBulkBar />
            </>
          )}
        </Page>
      )}
      {phone ? <PhoneEditor /> : editorOpen && <DockedEditor />}
    </div>
  )
}
