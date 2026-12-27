import type { DocumentService } from '@keiko/commands'
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from 'pdfjs-dist'
import type { TextContent, TextItem } from 'pdfjs-dist/types/src/display/api'
// oxlint-disable-next-line import/default -- Vite's `?url` import: the file's address, made at build
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { inParallel } from '@/shared/lib/inParallel'

GlobalWorkerOptions.workerSrc = workerUrl

const PARALLEL_PAGES = 4

export const textItems = (content: TextContent): TextItem[] =>
  content.items.filter((item): item is TextItem => 'str' in item)

/** Highlights are ranges of this text. */
export const pageText = (items: readonly TextItem[]) =>
  items.map((item) => item.str + (item.hasEOL ? '\n' : '')).join('')

/** By file id: a viewer and a text read share one. */
const open = new Map<string, Promise<PDFDocumentProxy>>()

export function openPdf(hash: string, load: (hash: string) => Promise<Blob | null>) {
  let document = open.get(hash)
  if (!document) {
    document = (async () => {
      const bytes = await load(hash)
      if (!bytes) throw new Error('missing')
      return getDocument({ data: new Uint8Array(await bytes.arrayBuffer()) }).promise
    })()
    document.catch(() => open.delete(hash))
    open.set(hash, document)
  }
  return document
}

export const pageTexts = (pdf: PDFDocumentProxy): Promise<string[]> =>
  inParallel(
    Array.from({ length: pdf.numPages }, (_, i) => i + 1),
    PARALLEL_PAGES,
    async (n) => pageText(textItems(await (await pdf.getPage(n)).getTextContent())),
  )

export function documentService(load: (hash: string) => Promise<Blob | null>): DocumentService {
  return {
    pages: async (blobId) => pageTexts(await openPdf(blobId, load)),
  }
}
