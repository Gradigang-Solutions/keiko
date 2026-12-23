import type { PDFDocumentProxy } from 'pdfjs-dist'
import { useEffect, useRef, useState } from 'react'
import { useBack } from '@/shared/hooks/screen/useBack'
import { useUiAction } from '@/shared/hooks/device/useUiAction'
import { pageText, textItems } from '@/features/material'

interface Match {
  page: number
  start: number
  end: number
}

export interface Found {
  text: string
  matches: Match[]
  at: number
}

export type DocumentSearch = ReturnType<typeof useDocumentSearch>

export function useDocumentSearch(
  pdf: PDFDocumentProxy | null,
  page: number,
  go: (page: number) => void,
) {
  const [search, setSearch] = useState<Found | null>(null)
  const input = useRef<HTMLInputElement>(null)
  useUiAction('doc.search.set', ({ open }) => {
    if (open === false) {
      setSearch(null)
      return
    }
    setSearch((current) => current ?? { text: '', matches: [], at: 0 })
    requestAnimationFrame(() => input.current?.select())
  })

  useBack(search !== null, () => setSearch(null))

  // Read once a search opens: typing doesn't start it over.
  const [texts, setTexts] = useState<string[] | null>(null)
  const searching = search !== null
  useEffect(() => {
    if (!searching || texts || !pdf) return
    let live = true
    void (async () => {
      const all: string[] = []
      for (let n = 1; n <= pdf.numPages; n++) {
        const content = await (await pdf.getPage(n)).getTextContent()
        all.push(pageText(textItems(content)))
      }
      if (live) setTexts(all)
    })()
    return () => {
      live = false
    }
  }, [searching, texts, pdf])
  const find = (text: string) => {
    const needle = text.trim().toLowerCase()
    const matches: Match[] = []
    if (needle && texts) {
      texts.forEach((onPage, i) => {
        const haystack = onPage.toLowerCase()
        for (let at = haystack.indexOf(needle); at >= 0; at = haystack.indexOf(needle, at + 1))
          matches.push({ page: i + 1, start: at, end: at + needle.length })
      })
    }
    const at = Math.max(
      0,
      matches.findIndex((match) => match.page >= page),
    )
    setSearch({ text, matches, at })
    if (matches[at]) go(matches[at].page)
  }
  const typed = search?.text
  useEffect(() => {
    if (texts && typed) find(typed)
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- only when the texts arrive
  }, [texts])
  const step = (by: 1 | -1) => {
    if (!search || search.matches.length === 0) return
    const at = (search.at + by + search.matches.length) % search.matches.length
    setSearch({ ...search, at })
    go(search.matches[at]!.page)
  }
  return { search, read: texts !== null, input, find, step }
}
