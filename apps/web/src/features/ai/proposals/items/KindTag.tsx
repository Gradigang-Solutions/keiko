import { Pill } from '@/components/controls/Pill'
import { useT } from '@/lib/i18n/useT'
import type { ItemImpact, SplitRole } from '../types'
import { tagOf } from '../useDescribe'

export function KindTag({ item, role }: { item: ItemImpact; role?: SplitRole | undefined }) {
  const t = useT()
  const fresh = item.creates !== null
  return (
    <Pill mono caps tone={fresh ? 'ok' : item.kind === 'reset' ? 'warn' : 'neutral'}>
      {t(role === 'split' ? 'ask.kind.split' : tagOf(item))}
    </Pill>
  )
}
