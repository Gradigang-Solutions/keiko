import { adminTabs, type AdminTab } from '@keiko/commands'
import type { MessageKey } from '@keiko/i18n'

export const sectionTitles: Record<AdminTab, MessageKey> = {
  overview: 'admin.tab.overview',
  accounts: 'admin.tab.accounts',
  registration: 'admin.tab.registration',
}

export const adminSection = (tab: string | undefined): AdminTab | null =>
  adminTabs.find((name) => name === tab) ?? null
