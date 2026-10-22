import { Input } from '@keiko/ui-web/components/input'
import { useEffect, useState } from 'react'
import { SettingRow } from '@/components/settings/SettingRow'
import { useDevice } from '@/lib/device/DeviceContext'
import { reportFailure } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { libraryLabel } from '@/lib/account/library'
import { reloadLibrary, useOpenLibrary } from '@/lib/account/openLibrary'
import { usePhone } from '@/lib/screen/usePhone'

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
        onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
      />
    </SettingRow>
  )
}
