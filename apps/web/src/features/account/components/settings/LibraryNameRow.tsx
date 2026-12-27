import { Input } from '@keiko/ui-web/components/input'
import { useEffect, useState } from 'react'
import { SettingRow } from '@/shared/ui/SettingRow'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { libraryLabel } from '@/shared/lib/account/library'
import { composing } from '@/shared/lib/composing'
import { reloadLibrary } from '../../lib/openLibrary'
import { useOpenLibrary } from '../../hooks/useOpenLibrary'
import { usePhone } from '@/shared/hooks/usePhone'

export function LibraryNameRow() {
  const t = useT()
  const device = useDevice()
  const phone = usePhone()
  const library = useOpenLibrary()
  const shown = libraryLabel(library, t('library.unnamed'))
  const [name, setName] = useState(shown)
  useEffect(() => setName(shown), [shown])
  if (library.accountId !== null) return null
  const save = async () => {
    const next = name.trim()
    if (!next || next === shown) return setName(shown)
    await device.registry.rename(library.id, next)
    await reloadLibrary(device)
  }
  return (
    <SettingRow
      stacked={phone}
      label={t('settings.libraryName')}
      description={t('settings.libraryNameBody')}
      htmlFor="library-name"
    >
      <Input
        id="library-name"
        dir="auto"
        className={phone ? 'w-full' : 'w-56'}
        maxLength={60}
        value={name}
        onChange={(event) => setName(event.target.value)}
        onBlur={() => void save().catch((error: unknown) => reportFailure(t, error))}
        onKeyDown={(event) => {
          if (composing(event)) return
          if (event.key === 'Enter') event.currentTarget.blur()
        }}
      />
    </SettingRow>
  )
}
