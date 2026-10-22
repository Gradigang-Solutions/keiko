import type { ReactNode } from 'react'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'
import { Section } from '@/components/panel/Section'

/** The "Cards" heading over what it titles: the templates on phone, the editor's columns wide. */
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
