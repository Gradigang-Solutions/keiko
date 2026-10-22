import type { ReactNode } from 'react'
import { usePhone } from '@/lib/screen/usePhone'
import { Panel } from '../panel/Panel'
import { Section } from '../panel/Section'

/** A titled panel of settings rows. */
export function SettingsGroup({
  title,
  caption,
  tone,
  children,
}: {
  title: string
  caption?: string
  tone?: 'danger'
  children: ReactNode
}) {
  const phone = usePhone()
  return (
    <Section
      title={title}
      caption={caption}
      heading={phone ? 'label' : 'title'}
      {...(tone ? { tone } : {})}
    >
      <Panel clip="hidden">{children}</Panel>
    </Section>
  )
}
