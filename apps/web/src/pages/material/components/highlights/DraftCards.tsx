import { Button } from '@keiko/ui-web/components/button'
import { Sparkle } from 'lucide-react'
import { Shimmer } from '@/shared/ui/feedback/Shimmer'
import { useProposalToast } from '@/shared/hooks/ai/useProposalToast'
import { useDevice } from '@/shared/lib/device/DeviceContext'
import { useBusy } from '@/shared/lib/device/errors'
import { useT } from '@/shared/hooks/i18n/useT'

export function DraftCards({ materialId }: { materialId: string }) {
  const t = useT()
  const { bus } = useDevice()
  const proposalToast = useProposalToast()
  const [busy, during] = useBusy()
  const draft = () =>
    void during(() =>
      proposalToast(
        {
          working: 'doc.drafting',
          proposed: 'doc.draftedCards',
          none: 'doc.draftedNone',
          review: 'doc.reviewDrafted',
        },
        () => bus.execute('ai.card.draftFromHighlights', { materialId }),
      ),
    )
  return (
    <div className="border-t border-line-soft px-4 py-3">
      <Button variant="outline" size="sm" className="w-full" disabled={busy} onClick={draft}>
        <Sparkle className="text-brand-text" />
        <Shimmer active={busy}>{t('doc.draftCards')}</Shimmer>
      </Button>
    </div>
  )
}
