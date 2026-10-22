import { Button } from '@keiko/ui-web/components/button'
import { LoaderCircle } from 'lucide-react'
import { SettingsGroup } from '@/components/settings/SettingsGroup'
import { useT } from '@/lib/i18n/useT'
import { ExportForm } from '../export/ExportForm'
import { ImportGroup } from './ImportGroup'

export function ImportExportSettings() {
  const t = useT()
  return (
    <>
      <ImportGroup />
      <SettingsGroup title={t('settings.group.export')}>
        <ExportForm
          id="settings-export"
          footer={(busy) => (
            <div className="flex justify-end px-4 py-3 sm:px-5">
              <Button type="submit" disabled={busy}>
                {busy && <LoaderCircle className="animate-spin" />}
                {t(busy ? 'settings.exporting' : 'settings.exportRun')}
              </Button>
            </div>
          )}
        />
      </SettingsGroup>
    </>
  )
}
