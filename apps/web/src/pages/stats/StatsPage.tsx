import { usePhone } from '@/shared/hooks/usePhone'
import { Page } from '@/shared/ui/page/Page'
import { StatsEditorProvider } from './components/edit/StatsEditorProvider'
import { StatsFilterProvider } from './components/filter/StatsFilterProvider'
import { StatsHeader } from './components/filter/StatsHeader'
import { StatsGrid } from './components/grid/StatsGrid'

export function StatsPage() {
  const phone = usePhone()
  return (
    <StatsFilterProvider>
      <StatsEditorProvider>
        <Page layout={phone ? 'phone' : 'wide'} gap="tight" top="bar">
          <StatsHeader />
          <StatsGrid />
        </Page>
      </StatsEditorProvider>
    </StatsFilterProvider>
  )
}
