import type { SettingsSection } from '@keiko/commands'
import { useParams } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { ConnectedAppsSettings } from './components/account/connectedApps/ConnectedAppsSettings'
import { AiLog } from './components/ai/log/AiLog'
import { AiSettings } from './components/ai/AiSettings'
import { ImportExportSettings } from './components/importExport/ImportExportSettings'
import { LibraryDangerZone } from './components/library/LibraryDangerZone'
import { NoteTypeList } from './components/noteTypes/list/NoteTypeList'
import { AppearanceSettings } from './components/preferences/AppearanceSettings'
import { GeneralSettings } from './components/preferences/GeneralSettings'
import { isSettingsSection } from './lib/sections'
import { PhoneSettingsSection } from './components/frame/PhoneSettingsSection'
import { ReviewSettings } from './components/preferences/ReviewSettings'
import { SettingsFrame } from './components/frame/SettingsFrame'
import { SettingsIndex } from './components/frame/SettingsIndex'
import { SettingsMenu } from './components/frame/SettingsMenu'
import { ShortcutSettings } from './components/ShortcutSettings'
import { SyncSettings } from './components/sync/SyncSettings'
import { usePhone } from '@/shared/hooks/usePhone'

const bodies: Record<SettingsSection, () => ReactNode> = {
  general: () => <GeneralSettings />,
  review: () => <ReviewSettings />,
  ai: () => <AiSettings />,
  aiLog: () => <AiLog />,
  appearance: () => <AppearanceSettings />,
  noteTypes: () => <NoteTypeList />,
  shortcuts: () => <ShortcutSettings />,
  sync: () => <SyncSettings />,
  connectedApps: () => <ConnectedAppsSettings />,
  data: () => (
    <>
      <ImportExportSettings />
      <LibraryDangerZone />
    </>
  ),
}

export function SettingsPage() {
  const { section } = useParams({ strict: false }) as { section?: string }
  const phone = usePhone()
  const current = isSettingsSection(section) ? section : null
  if (phone) {
    if (!current) return <SettingsIndex />
    return <PhoneSettingsSection section={current}>{bodies[current]()}</PhoneSettingsSection>
  }
  const shown = current ?? 'general'
  if (shown === 'aiLog') return <SettingsFrame section="aiLog">{bodies.aiLog()}</SettingsFrame>
  return (
    <SettingsFrame section={shown} menu={<SettingsMenu current={shown} />}>
      {bodies[shown]()}
    </SettingsFrame>
  )
}
