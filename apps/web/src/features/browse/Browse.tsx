import { CommandKeys } from '@/components/CommandKeys'
import { browseColumns, sortsDescending } from '@keiko/commands'
import { withoutQueryTerm, withQueryTerm } from '@keiko/core'
import { Dialog, DialogContent, DialogTitle } from '@keiko/ui-web/components/dialog'
import { Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useUiAction } from '@/lib/actions'
import { useDevice } from '@/lib/deviceContext'
import { CardEditor } from '@/features/editor'
import { reportFailure, useRun } from '@/lib/errors'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'
import { PhoneBar } from '@/components/PhoneBar'
import { useScreenKeys } from '@/lib/shortcuts'
import { saveView, useView } from '@/lib/views'
import { BulkBar } from './BulkBar'
import { CardList } from './CardList'
import { CardTable, ColumnsMenu } from './CardTable'
import { DockedEditor } from './DockedEditor'
import { AddFilter, filtersOf, NoResults, Pill } from './Filters'
import { allCardIds, useCardPages } from './cards'
import { type CardSummary } from '@/lib/cards'

/** Filters are views of the query: the query is the only state. */
export function Browse({ initialQuery }: { initialQuery: string }) {
  const t = useT()
  const phone = usePhone()
  const { bus } = useDevice()
  const run = useRun()
  const [query, setQuery] = useState(initialQuery)
  const [typed, setTyped] = useState(initialQuery)
  useEffect(() => {
    setQuery(initialQuery)
    setTyped(initialQuery)
  }, [initialQuery])
  useEffect(() => {
    const timer = setTimeout(() => setQuery(typed), 250)
    return () => clearTimeout(timer)
  }, [typed])

  const sort = useView('browse.sort')
  const columns = useView('browse.columns')
  const editor = useView('browse.editor')
  const [maximized, setMaximized] = useState(false)
  const [want, setWant] = useState(200)
  const results = useCardPages(query, sort, want)
  const cards = results?.cards ?? []
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [active, setActive] = useState<string | null>(null)
  const [selecting, setSelecting] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => setWant(200), [query, sort])
  // Asking again before they arrive would restart the read for each request.
  const loadMore = () => {
    if (results?.more && cards.length >= want) setWant(cards.length + 200)
  }
  const shown = active && cards.some((c) => c.id === active) ? active : (cards[0]?.id ?? null)

  const setTerms = (next: string) => {
    setTyped(next)
    setQuery(next)
  }
  const step = (by: 1 | -1) => {
    const i = cards.findIndex((c) => c.id === shown)
    const next = cards[Math.max(0, Math.min(cards.length - 1, i + by))]
    if (next) setActive(next.id)
    if (i + by >= cards.length - 20) loadMore()
  }
  const toggle = (card: CardSummary) =>
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(card.id)) next.delete(card.id)
      else next.add(card.id)
      return next
    })
  const selectAll = async () => {
    try {
      setSelected(new Set(await allCardIds(bus, query)))
    } catch (error) {
      reportFailure(t, error)
    }
  }

  useUiAction('pageFilter.focus', () => input.current?.focus())
  useUiAction('browse.selection.set', ({ cardIds }) => {
    if (cardIds) {
      setSelected(new Set(cardIds))
    } else {
      const card = cards.find((c) => c.id === shown)
      if (card) toggle(card)
    }
  })
  useUiAction('browse.selection.all', () => void selectAll())
  useUiAction('browse.selection.clear', () => {
    setSelected(new Set())
    setSelecting(false)
  })
  useUiAction('cardEditor.close', () => {
    if (phone) setEditing(null)
    else saveView('browse.editor', { ...editor, open: false })
  })

  useScreenKeys(
    'browse',
    {
      'ui.browse.selection.set': () => run('ui.browse.selection.set'),
      'ui.browse.selection.all': () => run('ui.browse.selection.all'),
      'ui.browse.selection.clear': () =>
        selected.size > 0 || selecting
          ? run('ui.browse.selection.clear')
          : editor.open && run('ui.cardEditor.close'),
    },
    {
      ArrowDown: () => step(1),
      ArrowUp: () => step(-1),
    },
  )

  const editorOpen = !phone && editor.open && shown !== null
  const visible = browseColumns.filter(
    (c) => columns.includes(c) && !(editorOpen && (c === 'deck' || c === 'interval')),
  )
  const terms = filtersOf(query)

  return (
    <div className="flex min-h-0 flex-1">
      {!(editorOpen && maximized) && (
        <div className="relative flex min-w-0 flex-1 flex-col gap-3 px-4 pt-4 sm:px-7 sm:pt-6">
          {phone && (selecting || selected.size > 0) && (
            <PhoneBar
              actions={
                <div className="flex flex-1 items-center justify-between text-[15px]">
                  <button
                    type="button"
                    className="text-brand-text"
                    onClick={() => void selectAll()}
                  >
                    {t('browse.selectAll')}
                  </button>
                  <span className="font-semibold">
                    {t('browse.selected', { count: selected.size })}
                  </span>
                  <button
                    type="button"
                    className="font-semibold text-brand-text"
                    onClick={() => run('ui.browse.selection.clear')}
                  >
                    {t('browse.done')}
                  </button>
                </div>
              }
            />
          )}
          <label className="flex h-10 items-center gap-2 rounded-lg border border-line bg-surface px-3 focus-within:border-brand/60">
            <Search className="size-4 text-ink-4" />
            <input
              ref={input}
              dir="auto"
              value={typed}
              spellCheck={false}
              aria-label={t('browse.query')}
              placeholder={t('browse.queryPlaceholder')}
              className="min-w-0 flex-1 bg-transparent font-mono text-[13px] outline-none placeholder:font-sans placeholder:text-ink-4"
              onChange={(event) => setTyped(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') setQuery(typed)
                if (event.key === 'Escape') input.current?.blur()
              }}
            />
            {!phone && <CommandKeys id="ui.pageFilter.focus" />}
          </label>
          <div className="flex flex-wrap items-center gap-2">
            {terms.map((term) => (
              <Pill
                key={term.start}
                term={term}
                onRemove={() => setTerms(withoutQueryTerm(query, term.text))}
              />
            ))}
            <AddFilter onAdd={(term) => setTerms(withQueryTerm(query, term))} />
            <span className="ms-auto text-[12.5px] text-ink-4">
              {results?.error ? (
                <span className="text-red">{results.error}</span>
              ) : (
                results && t('browse.count', { count: results.total })
              )}
            </span>
            {phone ? (
              !selecting && (
                <button
                  type="button"
                  className="text-[13px] text-brand-text"
                  onClick={() => setSelecting(true)}
                >
                  {t('browse.select')}
                </button>
              )
            ) : (
              <ColumnsMenu
                columns={columns}
                onChange={(next) => saveView('browse.columns', next)}
              />
            )}
          </div>
          {results && results.total === 0 && !results.error ? (
            <NoResults query={query} terms={terms} onSet={setTerms} />
          ) : phone ? (
            <CardList
              cards={cards}
              total={results?.total ?? 0}
              selected={selected}
              selecting={selecting || selected.size > 0}
              onToggle={toggle}
              onOpen={(card) => {
                setActive(card.id)
                setEditing(card.id)
              }}
              onEnd={loadMore}
            />
          ) : (
            <CardTable
              cards={cards}
              total={results?.total ?? 0}
              columns={visible}
              sort={sort}
              selected={selected}
              active={editorOpen ? shown : null}
              onSort={(by) =>
                saveView('browse.sort', {
                  by,
                  descending: sort.by === by ? !sortsDescending(sort) : false,
                })
              }
              onToggle={toggle}
              onToggleAll={() =>
                selected.size > 0
                  ? run('ui.browse.selection.clear')
                  : run('ui.browse.selection.all')
              }
              onActivate={(card) => {
                setActive(card.id)
                if (!editor.open) saveView('browse.editor', { ...editor, open: true })
              }}
              onEnd={loadMore}
            />
          )}
          {selected.size > 0 && (
            <BulkBar
              cardIds={[...selected]}
              onClear={() => run('ui.browse.selection.clear')}
              onDone={() => setSelected(new Set())}
            />
          )}
        </div>
      )}
      {editorOpen && shown && (
        <DockedEditor
          cardId={shown}
          width={editor.width}
          maximized={maximized}
          position={cards.findIndex((c) => c.id === shown) + 1}
          total={results?.total ?? 0}
          onStep={step}
          onResize={(width) => saveView('browse.editor', { ...editor, width })}
          onMaximize={() => setMaximized((m) => !m)}
          onClose={() => run('ui.cardEditor.close')}
        />
      )}
      {phone && (
        <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
          <DialogContent
            showCloseButton={false}
            className="inset-0 h-dvh w-full max-w-none translate-x-0 translate-y-0 gap-0 rounded-none p-0"
          >
            <DialogTitle className="sr-only">{t('editor.card')}</DialogTitle>
            {editing && <CardEditor cardId={editing} onClose={() => setEditing(null)} />}
          </DialogContent>
        </Dialog>
      )}
    </div>
  )
}
