import type { DocumentService } from '@keiko/commands'
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from 'pdfjs-dist'
import type { TextContent, TextItem } from 'pdfjs-dist/types/src/display/api'
// oxlint-disable-next-line import/default -- Vite's `?url` import: the file's address, made at build
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = workerUrl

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
