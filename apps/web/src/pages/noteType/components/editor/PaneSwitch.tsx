import { useT } from '@/shared/hooks/i18n/useT'
import { Segmented } from '@/shared/ui/controls/Segmented'

export type NoteTypePane = 'edit' | 'preview'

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
