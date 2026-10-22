import { Kbd } from '@keiko/ui-web/components/kbd'
import { Search as SearchIcon } from 'lucide-react'
import type { KeyboardEvent } from 'react'
import { useT } from '@/shared/hooks/i18n/useT'
import { PhoneTextButton } from '@/shared/ui/buttons/PhoneTextButton'
import { LauncherBar } from '@/shared/ui/launcher/LauncherBar'
import { LauncherInput } from '@/shared/ui/launcher/LauncherInput'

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
