import { RECALCULATE_ASK } from '@keiko/commands'
import { effectivePresetSettings } from '@keiko/core'
import { useState } from 'react'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { useQuery } from '@/shared/hooks/read/useQuery'
import { useLongChanges } from '@/shared/hooks/useLongChanges'
import {
  editedSettings,
  type Inherited,
  type Own,
  type SetStudySetting,
  withEdit,
} from '../lib/settingsDraft'

export function usePresetDraft({
  presetId,
  open,
  onClose,
}: {
  presetId: string
  open: boolean
  onClose: () => void
}) {
  const t = useT()
  const { bus } = useDevice()
  const changes = useLongChanges()
  const preset = useQuery('preset.get', open ? { presetId } : null)
  const [draft, setDraft] = useState<Own>({})
  const [saving, setSaving] = useState(false)
  const opened = open ? presetId : null
  const [lastOpened, setLastOpened] = useState(opened)
  if (lastOpened !== opened) {
    setLastOpened(opened)
    if (opened) setDraft({})
  }
  const own = preset ? ({ ...(preset.settings as Own), ...draft } as Own) : null
  const inherited: Inherited | null = preset
    ? { from: 'review', values: effectivePresetSettings({}, preset.defaults) }
    : null
  const edits = preset ? editedSettings(draft, preset.settings as Own) : {}
  const edited = Object.keys(edits).length > 0
  const reach = useQuery(
    'review.reschedule.count',
    edited ? { commandId: 'preset.update', params: { presetId, ...edits } } : null,
  )
  const longReach = reach !== undefined && reach.cards >= RECALCULATE_ASK ? reach : null
  const effective =
    preset && own
      ? edited
        ? effectivePresetSettings(own, preset.defaults)
        : preset.effective
      : null
  const save = () => {
    if (!edited) {
      onClose()
      return
    }
    const params = { presetId, ...edits }
    setSaving(true)
    // Closed first: a long save shows its progress in its own dialog.
    onClose()
    ;(longReach
      ? changes.runShown('preset.update', params, longReach)
      : bus.execute('preset.update', params)
    )
      .catch((error: unknown) => reportFailure(t, error))
      .finally(() => setSaving(false))
  }
  const set: SetStudySetting = (key, value) => {
    if (preset && inherited)
      setDraft((now) => withEdit(now, preset.settings as Own, inherited, key, value))
  }
  return { preset, own, effective, inherited, edits, edited, reach: longReach, saving, set, save }
}
