import type { SettingsSection } from '@keiko/commands'
import { useParams } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { ConnectedAppsSettings } from '@/features/account'
import { AiLog, AiSettings } from '@/features/ai'
import { ImportExportSettings } from '@/features/importExport'
import { LibraryDangerZone } from '@/features/library'
import { NoteTypeList } from '@/features/noteTypes'
import {
  AppearanceSettings,
  GeneralSettings,
  isSettingsSection,
  PhoneSettingsSection,
  ReviewSettings,
  SettingsFrame,
  SettingsIndex,
  SettingsMenu,
  ShortcutSettings,
} from '@/features/settings'
import { SyncSettings } from '@/features/sync'
import { usePhone } from '@/lib/screen/usePhone'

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
