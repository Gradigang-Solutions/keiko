import { Kbd } from '@keiko/ui-web/components/kbd'
import { Search as SearchIcon } from 'lucide-react'
import type { KeyboardEvent } from 'react'
import { useT } from '@/lib/i18n/useT'
import { PhoneTextButton } from '@/components/buttons/PhoneTextButton'
import { LauncherBar } from '@/components/launcher/LauncherBar'
import { LauncherInput } from '@/components/launcher/LauncherInput'

/** The search input, with Cancel on phone and an Esc hint on wide screens. */
export function SearchBar({
  query,
  onType,
  onKey,
  onCancel,
  phone,
}: {
  query: string
  onType: (text: string) => void
  onKey: (event: KeyboardEvent) => void
  onCancel: () => void
  phone: boolean
}) {
  const t = useT()
  return (
    <LauncherBar compact={phone}>
      <SearchIcon className="size-5 text-ink-4" />
      <LauncherInput
        value={query}
        placeholder={t('shell.searchPlaceholder')}
        aria-label={t('search.title')}
        onChange={(event) => onType(event.target.value)}
        onKeyDown={onKey}
      />
      {phone ? (
        <PhoneTextButton onClick={onCancel}>{t('dialog.cancel')}</PhoneTextButton>
      ) : (
        <Kbd>Esc</Kbd>
      )}
    </LauncherBar>
  )
}
