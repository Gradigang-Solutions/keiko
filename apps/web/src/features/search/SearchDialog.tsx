import { Kbd } from '@keiko/ui-web/components/kbd'
import { Shortcut } from '@keiko/ui-web/components/shortcut'
import { CornerDownLeft } from 'lucide-react'
import { useT } from '@/lib/i18n/useT'
import { usePhone } from '@/lib/screen/usePhone'
import { KeyHint } from '@/components/launcher/KeyHint'
import { KeyHints } from '@/components/launcher/KeyHints'
import { LauncherDialog } from '@/components/launcher/LauncherDialog'
import { SearchBar } from './SearchBar'
import { SearchFilters } from './SearchFilters'
import { SearchResults } from './SearchResults'
import { useSearch } from './useSearch'

/** The search dialog: the bar, the filters once typing, the results, and the key hints. */
export function SearchDialog() {
  const t = useT()
  const phone = usePhone()
  const search = useSearch()
  return (
    <LauncherDialog
      open={search.open}
      onClose={search.close}
      phone={phone}
      title={t('search.title')}
      description={t('shell.searchPlaceholder')}
      width="search"
    >
      <SearchBar
        query={search.query}
        onType={search.type}
        onKey={search.onKey}
        onCancel={search.close}
        phone={phone}
      />
      {search.needle && (
        <SearchFilters
          filter={search.filter}
          onFilter={search.setFilter}
          results={search.results}
          phone={phone}
        />
      )}
      <SearchResults
        rows={search.rows}
        active={search.active}
        onActive={search.setActive}
        list={search.list}
        searched={search.needle ? search.results !== undefined : null}
        query={search.settled.trim()}
        phone={phone}
      />
      {!phone && (
        <KeyHints>
          <KeyHint
            keys={
              <>
                <Kbd>↑</Kbd>
                <Kbd>↓</Kbd>
              </>
            }
          >
            {t('search.navigate')}
          </KeyHint>
          <KeyHint
            keys={
              <Kbd>
                <CornerDownLeft className="size-3" />
              </Kbd>
            }
          >
            {t('search.open')}
          </KeyHint>
          {search.canAsk && (
            <KeyHint keys={<Shortcut keys="Mod+Enter" />}>{t('search.askAiHint')}</KeyHint>
          )}
          <KeyHint keys={<Kbd>Tab</Kbd>} end>
            {t('search.switchFilter')}
          </KeyHint>
        </KeyHints>
      )}
    </LauncherDialog>
  )
}
