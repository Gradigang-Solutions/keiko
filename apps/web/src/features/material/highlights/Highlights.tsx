import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from '@keiko/ui-web/components/drawer'
import { Highlighter } from 'lucide-react'
import { useState } from 'react'
import { EmptyNote } from '@/components/feedback/EmptyNote'
import { PanelTitle } from '@/components/panel/PanelTitle'
import { useAiEnabled } from '@/lib/ai/useAiEnabled'
import { useT } from '@/lib/i18n/useT'
import { usePhone } from '@/lib/screen/usePhone'
import { DraftCards } from './DraftCards'
import { HighlightItem } from './HighlightItem'
import { useHighlights, type Highlight } from './useHighlights'

/** The highlights panel on wide, the drawer on phone. */
export function Highlights({
  materialId,
  open,
  onOpenChange,
  active,
  onShow,
  onMakeCard,
}: {
  materialId: string
  open: boolean
  onOpenChange: (open: boolean) => void
  active: string | null
  onShow: (highlight: Highlight) => void
  onMakeCard: (highlight: Highlight) => void
}) {
  const t = useT()
  const phone = usePhone()
  const ai = useAiEnabled()
  const { highlights, made, draftable } = useHighlights(materialId)
  const [editing, setEditing] = useState<string | null>(null)
  const list =
    highlights.length === 0 ? (
      <EmptyNote align="start" inset icon={<Highlighter />}>
        {t('doc.noHighlights')}
      </EmptyNote>
    ) : (
      <ul>
        {highlights.map((h) => (
          <HighlightItem
            key={h.id}
            highlight={h}
            active={h.id === active}
            editing={editing === h.id}
            onEditing={(on) => setEditing(on ? h.id : null)}
            onShow={() => onShow(h)}
            onMakeCard={() => onMakeCard(h)}
          />
        ))}
      </ul>
    )
  const draft = ai && draftable && <DraftCards materialId={materialId} />

  if (phone) {
    return (
      <Drawer open={open} onOpenChange={onOpenChange}>
        <DrawerContent>
          <DrawerHeader>
            <DrawerTitle>{t('doc.highlights')}</DrawerTitle>
            <DrawerDescription>{t('doc.madeIntoCards', { count: made })}</DrawerDescription>
          </DrawerHeader>
          <div className="min-h-0 overflow-y-auto">
            {list}
            {draft}
          </div>
        </DrawerContent>
      </Drawer>
    )
  }
  if (!open) return null
  return (
    <aside className="flex w-[300px] shrink-0 flex-col border-s border-line-soft bg-surface max-md:hidden">
      <div className="border-b border-line-soft px-4 py-3">
        <PanelTitle
          size="body"
          title={t('doc.highlights')}
          count={highlights.length}
          detail={t('doc.madeIntoCards', { count: made })}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">{list}</div>
      {draft}
    </aside>
  )
}
