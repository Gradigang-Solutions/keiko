import { useRun } from '@/shared/lib/device/errors'
import { useScreenKeys } from '@/shared/hooks/keys/useScreenKeys'
import type { BrowseSelection } from './useBrowseSelection'

export function useBrowseKeys(
  { selected, selecting }: BrowseSelection,
  editorOpen: boolean,
  step: (by: 1 | -1) => void,
) {
  const run = useRun()
  useScreenKeys(
    'browse',
    {
      'ui.browse.selection.set': () => run('ui.browse.selection.set'),
      'ui.browse.selection.all': () => run('ui.browse.selection.all'),
      'ui.browse.selection.clear': () =>
        selected.size > 0 || selecting
          ? run('ui.browse.selection.clear')
          : editorOpen && run('ui.cardEditor.close'),
    },
    {
      ArrowDown: () => step(1),
      ArrowUp: () => step(-1),
    },
  )
}
