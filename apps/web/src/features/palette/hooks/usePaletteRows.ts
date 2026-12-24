import type { CommandListItem } from '@keiko/commands'
import type { MessageKey } from '@keiko/i18n'
import { useMemo } from 'react'
import { useAccount } from '@/features/account'
import { useIsAdmin } from '@/features/admin'
import { useT } from '@/shared/hooks/i18n/useT'
import { hasSystemColors } from '@/shared/lib/native/systemThemes'
import { useSystemColors } from '@/theme/theme'
import { groupTitles, paletteOf } from '../lib/groups'
import { rankRows, type Listed, type Picker, type Row } from '../lib/rankRows'
import { settingKey, themeKeys } from '../lib/values'

const pickTitles: Partial<Record<string, MessageKey>> = {
  'review.start': 'palette.studyDeck',
}

export function usePaletteRows(
  commands: readonly CommandListItem[] | undefined,
  text: string,
  recent: readonly string[],
  titleOf: (item: CommandListItem, picker?: Picker) => string,
  locationOf: (item: CommandListItem) => string | null,
): Row[] {
  const t = useT()
  const { signedIn } = useAccount()
  const { admin } = useIsAdmin()
  const systemColors = useSystemColors()
  return useMemo(() => {
    const offered = (commands ?? []).filter(
      (item) =>
        (signedIn || !paletteOf(item).account) &&
        (admin || !paletteOf(item).admin) &&
        (hasSystemColors || settingKey(item) !== 'appearance.systemColors') &&
        !(systemColors && themeKeys.has(settingKey(item) ?? '')),
    )
    const all: Listed[] = offered.filter((item) => paletteOf(item).listed).map((item) => ({ item }))
    for (const item of offered) {
      const kind = paletteOf(item).picks
      if (!kind) continue
      const title = pickTitles[item.id]
      all.push({ item, picker: { kind, ...(title ? { title } : {}) } })
    }
    for (const item of commands ?? []) if (item.keys) all.push({ item, shortcut: true })
    return rankRows(all, text, recent, (row) => ({
      title: titleOf(row.item, row.picker),
      where: row.shortcut
        ? t('settings.shortcuts')
        : (locationOf(row.item) ?? t(groupTitles[paletteOf(row.item).group])),
    }))
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- `titleOf` follows the language
  }, [commands, text, recent, signedIn, admin, systemColors])
}
