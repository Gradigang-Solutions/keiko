import { Download, RotateCw } from 'lucide-react'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { shell } from '@/shared/lib/native/shell'
import type { VersionNotice } from '@/shared/lib/sync/versionNotice'
import { APP_VERSION, RELEASES, updateFor } from '@/shared/lib/sync/versions'
import type { MenuAction } from '../components/status/AccountMenu'
import { reload } from '../lib/reload'

export interface VersionMessage {
  title: string
  body: string
  action: MenuAction | null
}

export function useVersionMessage(): (notice: VersionNotice) => VersionMessage {
  const t = useT()
  const update = (version: string | null): MenuAction => {
    const app = shell()
    if (!app) return { label: t('app.reload'), icon: RotateCw, run: () => void reload() }
    const url = (version && updateFor(version, APP_VERSION)) || RELEASES
    return {
      label: t('app.download'),
      icon: Download,
      run: () => void app.openBrowser({ url }).catch((error: unknown) => reportFailure(t, error)),
    }
  }
  return ({ kind, version }) => {
    if (kind === 'serverTooOld') {
      const body = version ? t('sync.serverBehindBody', { version }) : t('sync.serverBehindUnknown')
      return { title: t('sync.serverBehind'), body, action: null }
    }
    return kind === 'appTooOld'
      ? { title: t('sync.appBehind'), body: t('sync.appBehindBody'), action: update(version) }
      : {
          title: t('app.updateAvailable'),
          body: t('app.updateBody', { version }),
          action: update(version),
        }
  }
}
