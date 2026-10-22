import { useSearch } from '@tanstack/react-router'
import { Page } from '@/components/page/Page'
import {
  BrowseProvider,
  CardList,
  CardTable,
  ColumnsMenu,
  DockedEditor,
  FilterBar,
  FloatingBulkBar,
  NoResults,
  PhoneBulkBar,
  PhoneEditor,
  QueryField,
  SelectButton,
  SelectionBar,
  useBrowseLayout,
} from '@/features/cards'
import { usePhone } from '@/lib/screen/usePhone'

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
        <Page width="workspace" gap="tight" top="tight" bottom="none" className="relative">
          {phone ? (
            <>
              <SelectionBar />
              <QueryField />
              <FilterBar end={<SelectButton />} />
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
