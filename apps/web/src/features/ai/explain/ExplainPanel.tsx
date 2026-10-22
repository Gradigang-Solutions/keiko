import type { ReactNode } from 'react'
import { OverlayPanel } from '@/components/sidePanel/OverlayPanel'
import { useT } from '@/lib/i18n/useT'

/** The overlay panel, a drawer on phone, that holds an explanation. */
export function ExplainPanel({
  phone,
  onClose,
  className,
  children,
}: {
  phone: boolean
  onClose: () => void
  className?: string
  children: ReactNode
}) {
  const t = useT()
  return (
    <OverlayPanel
      label={t('ask.explain')}
      closeLabel={t('ask.closeExplain')}
      phone={phone}
      onClose={onClose}
      className={className ?? ''}
      drawerClassName="has-[[data-expanded]]:h-[85dvh]"
    >
      {children}
    </OverlayPanel>
  )
}
