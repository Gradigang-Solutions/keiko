import type { CommandGroup, CommandListItem } from '@keiko/commands'
import type { MessageKey } from '@keiko/i18n'

export type Group = CommandGroup | 'recent' | 'shortcuts'

export const groupTitles: Record<Group, MessageKey> = {
  recent: 'palette.recent',
  navigate: 'palette.navigate',
  create: 'palette.create',
  review: 'palette.review',
  app: 'palette.app',
  sync: 'palette.sync',
  settings: 'screen.settings',
  shortcuts: 'settings.shortcuts',
}

export const groupOrder: Group[] = [
  'recent',
  'create',
  'review',
  'sync',
  'settings',
  'shortcuts',
  'navigate',
  'app',
]

export const paletteOf = (item: CommandListItem) =>
  item.palette ?? { group: 'app' as const, listed: false }

export const groupOf = (row: { item: CommandListItem; shortcut?: true }): Group =>
  row.shortcut ? 'shortcuts' : paletteOf(row.item).group

export const PALETTE_LIST = 'palette-options'
