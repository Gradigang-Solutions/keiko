import { settingsSections, type SettingsSection } from '@keiko/commands'
import type { MessageKey } from '@keiko/i18n'

const titles: Record<SettingsSection, MessageKey> = {
  general: 'settings.general',
  review: 'settings.review',
  ai: 'settings.ai',
  appearance: 'settings.appearance',
  noteTypes: 'settings.noteTypes',
  shortcuts: 'settings.shortcuts',
  sync: 'settings.sync',
  connectedApps: 'settings.connectedApps',
  data: 'settings.data',
  aiLog: 'settings.aiLog',
}

const menu = [
  'general',
  'review',
  'ai',
  'appearance',
  'noteTypes',
  'shortcuts',
  'sync',
  'connectedApps',
  'data',
] as const satisfies readonly SettingsSection[]

export const menuSections = menu.map((section) => ({ section, title: titles[section] }))

export const sectionTitle = (section: SettingsSection): MessageKey => titles[section]

export const sectionBack = (
  section: SettingsSection,
): { label: MessageKey; section?: SettingsSection } =>
  section === 'aiLog' ? { label: 'settings.ai', section: 'ai' } : { label: 'screen.settings' }

export const isSettingsSection = (section: string | undefined): section is SettingsSection =>
  section !== undefined && (settingsSections as readonly string[]).includes(section)
