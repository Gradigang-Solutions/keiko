import type { ReactNode } from 'react'
import { useT } from '@/shared/hooks/i18n/useT'
import { usePhone } from '@/shared/hooks/usePhone'
import { Section } from '@/shared/ui/panel/Section'

export function TemplatesHeading({ children }: { children: ReactNode }) {
  const t = useT()
  const phone = usePhone()
  return (
    <Section
      title={t('noteTypes.cards')}
      caption={t('noteTypes.cardsCaption')}
      heading={phone ? 'label' : 'title'}
    >
      {children}
    </Section>
  )
}
