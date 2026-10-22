import { CommandKeys } from '@/components/CommandKeys'
import { browseColumns, sortsDescending } from '@keiko/commands'
import { withoutQueryTerm, withQueryTerm } from '@keiko/core'
import { Dialog, DialogContent, DialogTitle } from '@keiko/ui-web/components/dialog'
import { useEffect, useRef, useState } from 'react'
import { useUiAction } from '@/lib/actions'
import { useDevice } from '@/lib/deviceContext'
import { CardEditor } from '@/features/editor'
import { reportFailure, useRun } from '@/lib/errors'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'
import { PhoneBar } from '@/components/PhoneBar'
import { PhoneTextButton } from '@/components/buttons/PhoneTextButton'
import { TextLink } from '@/components/buttons/TextLink'
import { FilterField } from '@/components/forms/FilterField'
import { Page } from '@/components/page/Page'
import { useScreenKeys } from '@/lib/shortcuts'
import { saveView, useView } from '@/lib/views'
import { BulkBar } from './BulkBar'
import { CardList } from './CardList'
import { CardTable, ColumnsMenu } from './CardTable'
import { DockedEditor } from './DockedEditor'
import { AddFilter, filtersOf, NoResults, Pill } from './Filters'
import { allCardIds, useCardPages } from './cards'
import { type CardSummary } from '@/lib/cards'
import { useSettled } from '@/lib/screen/useSettled'

/** Filters are views of the query: the query is the only state. */
export function Browse({ initialQuery }: { initialQuery: string }) {
  const t = useT()
  const phone = usePhone()
  const { bus } = useDevice()
  const run = useRun()
  const [typed, setTyped] = useState(initialQuery)
  const [query, settleQuery] = useSettled(typed, 250)
  useEffect(() => {
    setTyped(initialQuery)
    settleQuery(initialQuery)
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- when the route's query changes
  }, [initialQuery])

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
    settleQuery(next)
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
        <Page width="workspace" gap="tight" top="tight" bottom="none" className="relative">
          {phone && (selecting || selected.size > 0) && (
            <PhoneBar
              actions={
                <div className="flex flex-1 items-center justify-between text-lead">
                  <PhoneTextButton onClick={() => void selectAll()}>
                    {t('browse.selectAll')}
                  </PhoneTextButton>
                  <span className="font-semibold">
                    {t('browse.selected', { count: selected.size })}
                  </span>
                  <PhoneTextButton strong onClick={() => run('ui.browse.selection.clear')}>
                    {t('browse.done')}
                  </PhoneTextButton>
                </div>
              }
            />
          )}
          <FilterField
            inputRef={input}
            value={typed}
            onChange={setTyped}
            spellCheck={false}
            mono
            label={t('browse.query')}
            placeholder={t('browse.queryPlaceholder')}
            onKeyDown={(event) => {
              if (event.key === 'Enter') settleQuery()
              if (event.key === 'Escape') input.current?.blur()
            }}
            {...(phone ? {} : { end: <CommandKeys id="ui.pageFilter.focus" /> })}
          />
          <div className="flex flex-wrap items-center gap-2">
            {terms.map((term) => (
              <Pill
                key={term.start}
                term={term}
                onRemove={() => setTerms(withoutQueryTerm(query, term.text))}
              />
            ))}
            <AddFilter onAdd={(term) => setTerms(withQueryTerm(query, term))} />
            <span className="ms-auto text-ui text-ink-4">
              {results?.error ? (
                <span className="text-red">{results.error}</span>
              ) : (
                results && t('browse.count', { count: results.total })
              )}
            </span>
            {phone ? (
              !selecting && (
                <TextLink onClick={() => setSelecting(true)}>{t('browse.select')}</TextLink>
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
        </Page>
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
