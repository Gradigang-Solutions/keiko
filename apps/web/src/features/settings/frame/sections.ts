import { settingsSections, type SettingsSection } from '@keiko/commands'
import type { MessageKey } from '@keiko/i18n'

export const menuSections: { section: Exclude<SettingsSection, 'aiLog'>; title: MessageKey }[] = [
  { section: 'general', title: 'settings.general' },
  { section: 'review', title: 'settings.review' },
  { section: 'ai', title: 'settings.ai' },
  { section: 'appearance', title: 'settings.appearance' },
  { section: 'noteTypes', title: 'settings.noteTypes' },
  { section: 'shortcuts', title: 'settings.shortcuts' },
  { section: 'sync', title: 'settings.sync' },
  { section: 'connectedApps', title: 'settings.connectedApps' },
  { section: 'data', title: 'settings.data' },
]

export const sectionTitle = (section: SettingsSection): MessageKey =>
  section === 'aiLog'
    ? 'settings.aiLog'
    : menuSections.find((each) => each.section === section)!.title

export const sectionBack = (
  section: SettingsSection,
): { label: MessageKey; section?: SettingsSection } =>
  section === 'aiLog' ? { label: 'settings.ai', section: 'ai' } : { label: 'screen.settings' }

export const isSettingsSection = (section: string | undefined): section is SettingsSection =>
  section !== undefined && (settingsSections as readonly string[]).includes(section)
