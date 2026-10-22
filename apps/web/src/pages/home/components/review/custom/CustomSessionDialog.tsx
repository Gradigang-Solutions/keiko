import { Switch } from '@keiko/ui-web/components/switch'
import { useState } from 'react'
import { useT } from '@/shared/hooks/i18n/useT'
import { FormDialog } from '@/shared/ui/dialogs/FormDialog'
import { FormField } from '@/shared/ui/forms/FormField'
import { OptionText } from '@/shared/ui/forms/OptionText'
import { useStartReview } from '@/features/review'
import { clampDays, sessionPreset, sessionScope } from '../../../lib/customSession'
import { ScopePicker, type ScopeFields } from './ScopePicker'
import { SessionPresetPicker, type PresetFields } from './SessionPresetPicker'

export function CustomSessionDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const t = useT()
  const startReview = useStartReview()
  const [scopeFields, setScopeFields] = useState<ScopeFields>({
    kind: 'all',
    deckId: '',
    topicId: '',
    query: '',
  })
  const [presetFields, setPresetFields] = useState<PresetFields>({
    preset: 'due',
    days: 1,
    flag: 'red',
  })
  const [reschedule, setReschedule] = useState(true)
  const scope = sessionScope(scopeFields.kind, scopeFields)
  const preset = sessionPreset(presetFields.preset, clampDays(presetFields.days), presetFields.flag)

  const start = async () => {
    if (!scope) return
    if (await startReview({ scope, custom: { preset, reschedule } })) onOpenChange(false)
  }

  return (
    <FormDialog
      open={open}
      onClose={() => onOpenChange(false)}
      title={t('custom.title')}
      description={t('custom.body')}
      gap="4"
      submitLabel={t('custom.start')}
      submitDisabled={!scope}
      onSubmit={() => void start()}
    >
      <FormField label={t('custom.scope')} gap="2">
        <ScopePicker
          value={scopeFields}
          onChange={(change) => setScopeFields((fields) => ({ ...fields, ...change }))}
        />
      </FormField>
      <FormField label={t('custom.preset')} gap="2">
        <SessionPresetPicker
          value={presetFields}
          onChange={(change) => setPresetFields((fields) => ({ ...fields, ...change }))}
        />
      </FormField>
      <label className="flex cursor-pointer items-start gap-3">
        <Switch checked={reschedule} onCheckedChange={setReschedule} className="mt-0.5" />
        <OptionText title={t('custom.reschedule')} body={t('custom.rescheduleHint')} />
      </label>
    </FormDialog>
  )
}
