import { useT } from '@/lib/i18n/useT'
import { Segmented } from '@/components/controls/Segmented'

export type NoteTypePane = 'edit' | 'preview'

/** Edit or Preview, on phone where the two don't fit side by side. */
export function PaneSwitch({
  pane,
  onPane,
}: {
  pane: NoteTypePane
  onPane: (pane: NoteTypePane) => void
}) {
  const t = useT()
  return (
    <Segmented
      label={t('noteTypes.pane')}
      fill
      value={pane}
      options={[
        { value: 'edit', label: t('noteTypes.edit') },
        { value: 'preview', label: t('noteTypes.preview') },
      ]}
      onChange={onPane}
    />
  )
}
