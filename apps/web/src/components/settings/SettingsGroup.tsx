import type { ReactNode } from 'react'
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
  return (
    <Section title={title} caption={caption} {...(tone ? { tone } : {})}>
      <Panel clip="hidden">{children}</Panel>
    </Section>
  )
}
