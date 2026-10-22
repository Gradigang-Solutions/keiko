import { ChevronLeft, ChevronRight, Search, X } from 'lucide-react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { useEffect, useRef, useState } from 'react'
import { useUiAction } from '@/lib/actions'
import { useRun } from '@/lib/errors'
import { useT } from '@/lib/language'
import { IconButton } from '@/components/buttons/IconButton'
import { pageText, textItems } from './pdf'

interface Match {
  page: number
  start: number
  end: number
}

interface Found {
  text: string
  matches: Match[]
  at: number
}

/** Find in the document: its pages' text, read once a search opens, and the match shown. */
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

export function SearchBar({
  search,
  read,
  input,
  find,
  step,
}: ReturnType<typeof useDocumentSearch> & { search: Found }) {
  const t = useT()
  const run = useRun()
  return (
    <div className="flex h-11 shrink-0 items-center gap-2 border-b border-line-soft px-4">
      <Search className="size-4 text-ink-4" />
      <input
        ref={input}
        dir="auto"
        autoFocus
        value={search.text}
        placeholder={t('doc.searchPlaceholder')}
        className="min-w-0 flex-1 bg-transparent text-body outline-none placeholder:text-ink-4"
        onChange={(event) => find(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            step(event.shiftKey ? -1 : 1)
          } else if (event.key === 'Escape') {
            run('ui.doc.search.set', { open: false })
          }
        }}
      />
      <span className="font-mono text-meta text-ink-4">
        {search.text.trim()
          ? read
            ? t('doc.matches', {
                at: search.matches.length ? search.at + 1 : 0,
                count: search.matches.length,
              })
            : '…'
          : ''}
      </span>
      <IconButton inkOnHover label={t('doc.previousMatch')} onClick={() => step(-1)}>
        <ChevronLeft className="rtl:-scale-x-100" />
      </IconButton>
      <IconButton inkOnHover label={t('doc.nextMatch')} onClick={() => step(1)}>
        <ChevronRight className="rtl:-scale-x-100" />
      </IconButton>
      <IconButton
        inkOnHover
        label={t('doc.closeSearch')}
        onClick={() => run('ui.doc.search.set', { open: false })}
      >
        <X />
      </IconButton>
    </div>
  )
}
