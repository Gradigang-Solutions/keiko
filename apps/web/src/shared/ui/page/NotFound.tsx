import type { MessageKey } from '@keiko/i18n'
import { useT } from '@/shared/hooks/i18n/useT'
import { Page } from './Page'
import { PageHeader } from './PageHeader'

export function NotFound({ title }: { title: MessageKey }) {
  const t = useT()
  return (
    <Page layout="wide">
      <PageHeader title={t(title)} />
    </Page>
  )
}
