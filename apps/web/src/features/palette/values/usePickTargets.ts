import { useMemo } from 'react'
import { useDeckOptions } from '@/components/decks/useDeckOptions'
import { useQuery } from '@/lib/read/useQuery'
import { fuzzy, searchable, type Picker } from '../commands/rankRows'

/** What a picker offers (decks, topics, presets or note types), filtered by the typed text. */
export function usePickTargets(
  open: boolean,
  picker: Picker | undefined,
  text: string,
): { id: string; path: string }[] {
  const decks = useDeckOptions(open)
  const topics = useQuery('topic.list', open ? { sort: 'name' } : null)
  const presets = useQuery('preset.list', open ? undefined : null)
  const noteTypes = useQuery('noteType.list', open ? undefined : null)
  return useMemo(() => {
    if (!picker) return []
    const items =
      (picker.kind === 'deck'
        ? decks
        : picker.kind === 'topic'
          ? topics
          : picker.kind === 'preset'
            ? presets?.map((preset) => ({ id: preset.id, path: preset.name }))
            : noteTypes
                ?.filter((type) => !type.builtIn)
                .map((type) => ({ id: type.id, path: type.name }))) ?? []
    const needle = searchable(text)
    if (!needle) return items.map((item) => ({ id: item.id, path: item.path }))
    return items
      .map((item) => ({ id: item.id, path: item.path, match: fuzzy(item.path, needle) }))
      .filter((item) => item.match !== null)
      .toSorted((a, b) => b.match!.score - a.match!.score)
      .map(({ id, path }) => ({ id, path }))
  }, [picker, decks, topics, presets, noteTypes, text])
}
