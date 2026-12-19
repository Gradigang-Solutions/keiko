import type { ReactNode } from 'react'
import { usePhone } from '@/shared/hooks/usePhone'
import { Panel } from './panel/Panel'
import { Section } from './panel/Section'

export function SettingsGroup({
  title,
  caption,
  end,
  tone,
  children,
}: {
  title: string
  caption?: string
  end?: ReactNode
  tone?: 'danger'
  children: ReactNode
}) {
  const phone = usePhone()
  return (
    <Section
      title={title}
      caption={caption}
      heading={phone ? 'label' : 'title'}
      end={end}
      {...(tone ? { tone } : {})}
    >
      <Panel clip="hidden">{children}</Panel>
    </Section>
  )
}
