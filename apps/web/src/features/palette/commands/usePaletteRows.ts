import type { CommandListItem } from '@keiko/commands'
import type { MessageKey } from '@keiko/i18n'
import { useMemo } from 'react'
import { useAccount } from '@/lib/account/useAccount'
import { useT } from '@/lib/i18n/useT'
import { groupTitles, paletteOf } from './groups'
import { rankRows, type Listed, type Picker, type Row } from './rankRows'

const pickTitles: Partial<Record<string, MessageKey>> = {
  'review.start': 'palette.studyDeck',
}

/** The palette's command rows for the typed text, with the recent commands first. */
export function usePaletteRows(
  commands: readonly CommandListItem[] | undefined,
  text: string,
  recent: readonly string[],
  titleOf: (item: CommandListItem, picker?: Picker) => string,
  locationOf: (item: CommandListItem) => string | null,
): Row[] {
  const t = useT()
  const { signedIn } = useAccount()
  return useMemo(() => {
    const offered = (commands ?? []).filter((item) => signedIn || !paletteOf(item).account)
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
  }, [commands, text, recent, signedIn])
}
