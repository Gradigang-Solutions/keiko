import { useParams } from '@tanstack/react-router'
import { useState } from 'react'
import { Page } from '@/shared/ui/page/Page'
import { PanelColumn } from '@/shared/ui/panel/PanelColumn'
import { PanelRow } from '@/shared/ui/panel/PanelRow'
import { AutoplaySection } from './components/editor/AutoplaySection'
import { ColorsSection } from './components/editor/ColorsSection'
import { DeleteSection } from './components/editor/DeleteSection'
import { DraftPreview } from './components/editor/DraftPreview'
import { FieldsSection } from './components/fields/FieldsSection'
import { NoteTypeDraft } from './components/NoteTypeDraft'
import { NoteTypeHeader } from './components/editor/NoteTypeHeader'
import { PaneSwitch, type NoteTypePane } from './components/editor/PaneSwitch'
import { TemplatesHeading } from './components/templates/TemplatesHeading'
import { TemplatesPanel } from './components/templates/TemplatesPanel'
import { usePhone } from '@/shared/hooks/usePhone'

export function NoteTypePage() {
  const { noteTypeId } = useParams({ strict: false }) as { noteTypeId: string }
  const phone = usePhone()
  const [pane, setPane] = useState<NoteTypePane>('edit')
  const sections = (
    <>
      <FieldsSection />
      <ColorsSection />
      <AutoplaySection />
      <DeleteSection />
    </>
  )
  if (phone)
    return (
      <NoteTypeDraft key={noteTypeId} noteTypeId={noteTypeId}>
        <div className="flex w-full flex-col gap-6 px-4 pt-4 pb-24">
          <NoteTypeHeader />
          <PaneSwitch pane={pane} onPane={setPane} />
          <PanelRow align="start" gap={6}>
            {pane === 'edit' ? (
              <PanelColumn basis={520} gap={8}>
                <TemplatesHeading>
                  <TemplatesPanel />
                </TemplatesHeading>
                {sections}
              </PanelColumn>
            ) : (
              <div className="w-full">
                <DraftPreview />
              </div>
            )}
          </PanelRow>
        </div>
      </NoteTypeDraft>
    )
  return (
    <NoteTypeDraft key={noteTypeId} noteTypeId={noteTypeId}>
      <Page layout="wide" className="max-w-none">
        <div className="flex w-full flex-col gap-6 pb-24">
          <NoteTypeHeader />
          <TemplatesHeading>
            <PanelRow align="start" gap={6}>
              <PanelColumn basis={520} gap={8}>
                <TemplatesPanel />
                {sections}
              </PanelColumn>
              <div className="sticky top-4 w-[440px] max-w-full shrink-0">
                <DraftPreview />
              </div>
            </PanelRow>
          </TemplatesHeading>
        </div>
      </Page>
    </NoteTypeDraft>
  )
}
