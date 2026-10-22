import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { RefObject } from 'react'
import { EmptyNote } from '@/components/feedback/EmptyNote'
import { useAiEnabled } from '@/lib/ai/useAiEnabled'
import { useT } from '@/lib/i18n/useT'
import { SelectionMenu } from '../highlights/SelectionMenu'
import type { HighlightActions } from '../highlights/useHighlightActions'
import { PdfPage, type PdfPageHandle } from './page/PdfPage'
import type { PageMark, PlacedSelection } from './types'

/** The grey surface around the page, with the menu over selected text. */
export function DocumentSurface({
  surface,
  pageRef,
  pdf,
  missing,
  page,
  width,
  marks,
  selection,
  actions,
}: {
  surface: RefObject<HTMLDivElement | null>
  pageRef: RefObject<PdfPageHandle | null>
  pdf: PDFDocumentProxy | null
  missing: boolean
  page: number
  width: number
  marks: readonly PageMark[]
  selection: PlacedSelection | null
  actions: HighlightActions
}) {
  const t = useT()
  const ai = useAiEnabled()
  return (
    <div
      ref={surface}
      className="relative min-w-0 flex-1 overflow-auto bg-[color-mix(in_srgb,var(--ink-1)_6%,var(--paper))] px-2 py-4 sm:px-6 sm:py-6"
    >
      {missing ? (
        <EmptyNote space="roomy" className="mx-auto max-w-[420px]">
          {t('doc.unavailable')}
        </EmptyNote>
      ) : pdf ? (
        <div className="mx-auto w-fit" dir="ltr">
          <PdfPage ref={pageRef} pdf={pdf} page={page} width={width} marks={marks} />
        </div>
      ) : (
        <EmptyNote space="roomy">{t('doc.loading')}</EmptyNote>
      )}
      {selection && (
        <SelectionMenu
          x={selection.x}
          y={selection.y}
          onHighlight={() => void actions.highlight(selection)}
          onMakeCard={() =>
            void actions.highlight(selection).then(async (id) => {
              if (id) await actions.makeCard(selection.text, id)
            })
          }
          {...(ai ? { onExplain: () => actions.explain(selection) } : {})}
        />
      )}
    </div>
  )
}
