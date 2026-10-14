import type { DocumentService } from '@keiko/commands'
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from 'pdfjs-dist'
import type { TextContent, TextItem } from 'pdfjs-dist/types/src/display/api'
// oxlint-disable-next-line import/default -- Vite's `?url` import: the file's address, made at build
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = workerUrl

/** The text runs of a page, as pdf.js gives them (marked content left out). */
export const textItems = (content: TextContent): TextItem[] =>
  content.items.filter((item): item is TextItem => 'str' in item)

/**
 * A page's text: its runs in order, a line break after each run that ends a line. Highlights
 * are ranges of it (`doc.highlight.create`), and `topic.material.get` reads it.
 */
export const pageText = (items: readonly TextItem[]) =>
  items.map((item) => item.str + (item.hasEOL ? '\n' : '')).join('')

/** Documents open, by file id: a viewer and a text read share one. */
const open = new Map<string, Promise<PDFDocumentProxy>>()

/** The PDF of file `hash`, its bytes read by `load` (null: not on this device or the server). */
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

/** The `documents` service: a document's text, page by page. */
export function documentService(load: (hash: string) => Promise<Blob | null>): DocumentService {
  return {
    async pages(blobId) {
      const pdf = await openPdf(blobId, load)
      const pages: string[] = []
      for (let n = 1; n <= pdf.numPages; n++) {
        const page = await pdf.getPage(n)
        pages.push(pageText(textItems(await page.getTextContent())))
      }
      return pages
    },
  }
}
