import { useT } from '@/lib/i18n/useT'
import { usePhone } from '@/lib/screen/usePhone'
import { ModelMenu } from './ModelMenu'
import { ModelSheet } from './ModelSheet'
import { useModelEffort } from './useModelEffort'

/** The chat's model and effort: a sheet on phone, a menu on wide. */
export function ModelEffort() {
  const t = useT()
  const phone = usePhone()
  const state = useModelEffort()
  const { current } = state
  if (state.models.length === 0) return null
  const label = (
    <span>
      <span className="text-ink-1">
        {current ? (current.short ?? current.name) : t('ask.model')}
      </span>
      {` · ${state.levelName(state.shown)}`}
    </span>
  )
  return phone ? (
    <ModelSheet state={state} label={label} />
  ) : (
    <ModelMenu state={state} label={label} />
  )
}
