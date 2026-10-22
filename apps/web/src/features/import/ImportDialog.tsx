import { abortImport, importedDeckName, runImport, type QueryMap } from '@keiko/commands'
import type { MessageKey } from '@keiko/i18n'
import { Button } from '@keiko/ui-web/components/button'
import { Checkbox } from '@keiko/ui-web/components/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
} from '@keiko/ui-web/components/drawer'
import { Progress } from '@keiko/ui-web/components/progress'
import {
  Check,
  FileArchive,
  History,
  Image as ImageIcon,
  Info,
  Layers,
  RectangleVertical,
  StickyNote,
} from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useUiAction } from '@/lib/actions'
import { useDevice } from '@/lib/deviceContext'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'
import { useQuery } from '@/lib/read'
import type { DeckNode } from '@/lib/decks'
import { DropZone } from '@/components/DropZone'
import { reportFailure, useRun } from '@/lib/errors'

export const ANKI_TYPES = '.apkg,.colpkg'

/** A file can't be a command param, so it waits here for the dialog `ui.import.open` opens. */
let handed: File | null = null
export const handImportFile = (file: File) => {
  handed = file
}
let openingHanded = false

/** Browsers open the picker only soon after a click or key press: false when it can't. */
function chooseFile(onChosen: () => void): boolean {
  if (navigator.userActivation && !navigator.userActivation.isActive) return false
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = ANKI_TYPES
  input.hidden = true
  const done = () => input.remove()
  input.addEventListener('cancel', done)
  input.addEventListener('change', () => {
    const file = input.files?.[0]
    done()
    if (!file) return
    handImportFile(file)
    onChosen()
  })
  document.body.append(input)
  input.click()
  return true
}

type Inspection = QueryMap['import.inspect']['result']
type Step =
  | { kind: 'choose' }
  | { kind: 'reading'; name: string }
  | { kind: 'inspect'; file: File; blobId: string; inspection: Inspection }
  | { kind: 'decks'; file: File; blobId: string; inspection: Inspection }
  | { kind: 'running'; importId: string }
  | { kind: 'done'; importId: string }
  | { kind: 'failed'; message: string }

const failed = (error: unknown): Step => ({
  kind: 'failed',
  message: error instanceof Error ? error.message : String(error),
})

const sizeOf = (bytes: number, format: ReturnType<typeof useFormat>) =>
  bytes >= 1024 * 1024
    ? `${format.number(Math.round((bytes / 1024 / 1024) * 10) / 10)} MB`
    : `${format.number(Math.ceil(bytes / 1024))} KB`

export function ImportDialog() {
  const t = useT()
  const run = useRun()
  const phone = usePhone()
  const { bus, files } = useDevice()
  const [open, setOpen] = useState(false)
  const [step, setStep] = useState<Step>({ kind: 'choose' })
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const controller = useRef<AbortController | null>(null)
  const running = step.kind === 'running'
  // Bumped on each open and close, so late work from an earlier one leaves the dialog alone.
  const attempt = useRef(0)

  const read = async (file: File, mine: number) => {
    setStep({ kind: 'reading', name: file.name })
    try {
      const blobId = await files.put(file)
      const inspection = await bus.query('import.inspect', { blobId })
      if (mine === attempt.current) setStep({ kind: 'inspect', file, blobId, inspection })
    } catch (error) {
      if (mine === attempt.current) setStep(failed(error))
    }
  }

  const start = async (
    importId: string,
    params: { blobId: string; name?: string; sourceDecks?: number[] },
    mine: number,
    cancel = new AbortController(),
  ) => {
    controller.current = cancel
    setProgress(null)
    setStep({ kind: 'running', importId })
    try {
      const result = await runImport(
        bus,
        { importId, ...params },
        {
          signal: cancel.signal,
          onProgress: (p) => {
            if (mine === attempt.current) setProgress({ done: p.done, total: p.total ?? 0 })
          },
        },
      )
      if (mine !== attempt.current) return
      setStep(result.status === 'finished' ? { kind: 'done', importId } : { kind: 'choose' })
      if (result.status !== 'finished') setOpen(false)
    } catch (error) {
      if (mine === attempt.current) setStep(failed(error))
    }
  }

  useUiAction('import.open', ({ importId }) => {
    const onChosen = () => run('ui.import.open')
    if (!importId && !handed && chooseFile(onChosen)) return
    const mine = ++attempt.current
    setOpen(true)
    if (importId) {
      // Cancelled before the import is read, it stays unfinished.
      const cancel = new AbortController()
      controller.current = cancel
      setProgress(null)
      setStep({ kind: 'running', importId })
      bus
        .query('import.get', { importId })
        .then((row) => {
          if (mine !== attempt.current) return
          if (row.status === 'finished') setStep({ kind: 'done', importId })
          else if (cancel.signal.aborted) {
            setStep({ kind: 'choose' })
            setOpen(false)
          } else void start(importId, { blobId: row.blobId }, mine, cancel)
        })
        .catch((error: unknown) => {
          if (mine === attempt.current) setStep(failed(error))
        })
      return
    }
    const file = handed
    handed = null
    if (file) void read(file, mine)
    else setStep({ kind: 'choose' })
  })

  // Once: a mount that runs its effects twice mustn't open it again without the file.
  useEffect(() => {
    if (!handed || openingHanded) return
    openingHanded = true
    void bus
      .execute('ui.import.open')
      .finally(() => {
        openingHanded = false
      })
      .catch((error: unknown) => reportFailure(t, error))
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- once, as the app opens
  }, [])

  const close = () => {
    if (running) return
    attempt.current++
    setOpen(false)
    setStep({ kind: 'choose' })
  }

  const Title = phone ? DrawerTitle : DialogTitle
  const Description = phone ? DrawerDescription : DialogDescription
  const body = (
    <>
      <DialogHeader>
        <Title>{t('import.title')}</Title>
        <Description>{t('import.body')}</Description>
      </DialogHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {step.kind === 'choose' && (
          <DropZone
            title={t('import.drop')}
            detail={t('import.dropDetail')}
            accept={ANKI_TYPES}
            multiple={false}
            onFiles={(chosen) => chosen[0] && void read(chosen[0], attempt.current)}
          />
        )}
        {step.kind === 'reading' && (
          <p className="py-8 text-center text-[14px] text-ink-3">
            {t('import.reading', { name: step.name })}
          </p>
        )}
        {step.kind === 'inspect' && <Inspect step={step} />}
        {step.kind === 'decks' && (
          <ChooseDecks
            inspection={step.inspection}
            onImport={(sourceDecks) =>
              void start(
                crypto.randomUUID(),
                { blobId: step.blobId, name: step.file.name, sourceDecks },
                attempt.current,
              )
            }
            onBack={() => setStep({ ...step, kind: 'inspect' })}
          />
        )}
        {step.kind === 'running' && (
          <div className="flex flex-col gap-3 py-4">
            <Progress
              value={progress && progress.total ? (100 * progress.done) / progress.total : 0}
            />
            <p className="text-[13.5px] text-ink-2">
              {progress
                ? t('import.progress', { done: progress.done, total: progress.total })
                : t('import.starting')}
            </p>
            <p className="flex items-start gap-2 text-[12.5px] text-ink-4">
              <Info className="mt-0.5 size-3.5 shrink-0" />
              {t('import.keepUsing')}
            </p>
          </div>
        )}
        {step.kind === 'done' && <Done importId={step.importId} onClose={close} />}
        {step.kind === 'failed' && (
          <p role="alert" className="py-6 text-[13.5px] text-red">
            {step.message}
          </p>
        )}
      </div>
      {step.kind === 'inspect' && (
        <DialogFooter>
          <Button variant="ghost" onClick={close}>
            {t('dialog.cancel')}
          </Button>
          <Button onClick={() => setStep({ ...step, kind: 'decks' })}>
            {t('import.chooseDecks')}
          </Button>
        </DialogFooter>
      )}
      {step.kind === 'running' && (
        <DialogFooter>
          <Button variant="outline" onClick={() => controller.current?.abort()}>
            {t('dialog.cancel')}
          </Button>
        </DialogFooter>
      )}
      {step.kind === 'failed' && (
        <DialogFooter>
          <Button variant="ghost" onClick={close}>
            {t('import.close')}
          </Button>
        </DialogFooter>
      )}
    </>
  )
  if (phone) {
    return (
      <Drawer open={open} onOpenChange={(on) => !on && close()} dismissible={!running}>
        <DrawerContent>
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden px-4 pt-2 pb-2">
            {body}
          </div>
        </DrawerContent>
      </Drawer>
    )
  }
  return (
    <Dialog open={open} onOpenChange={(on) => !on && close()}>
      <DialogContent
        showCloseButton={!running}
        className="flex max-h-[90dvh] flex-col gap-4 overflow-hidden sm:max-w-[640px]"
      >
        {body}
      </DialogContent>
    </Dialog>
  )
}

function Inspect({ step }: { step: Extract<Step, { kind: 'inspect' }> }) {
  const t = useT()
  const format = useFormat()
  const { file, inspection } = step
  const totals = inspection.totals
  return (
    <div className="flex flex-col gap-4 text-[13.5px]">
      <div className="flex items-center gap-3 rounded-lg border border-line px-3 py-2.5">
        <FileArchive className="size-5 text-ink-3" />
        <span className="flex min-w-0 flex-col">
          <span dir="auto" className="truncate font-mono text-[13px]">
            {file.name}
          </span>
          <span className="text-[12px] text-ink-4">
            {sizeOf(file.size, format)} ·{' '}
            {/\.colpkg$/i.test(file.name) ? t('import.collection') : t('import.deckPackage')}
          </span>
        </span>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
        {(
          [
            ['import.notes', totals.notes],
            ['import.cards', totals.cards],
            ['import.reviews', totals.reviews],
            ['import.media', totals.media],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="flex flex-col rounded-lg bg-pane px-3 py-2">
            <dt className="text-[12px] text-ink-4">{t(label)}</dt>
            <dd className="text-[17px] font-semibold">{format.number(value)}</dd>
          </div>
        ))}
      </dl>
      {totals.media > 0 && (
        <p className="text-[12.5px] text-ink-3">
          {t('import.mediaSize', { size: sizeOf(inspection.mediaBytes, format) })}
        </p>
      )}
      <div className="flex flex-col gap-1">
        <span className="text-[12px] font-medium tracking-[0.04em] text-ink-4 uppercase">
          {t('import.noteTypes')}
        </span>
        <span dir="auto" className="text-ink-2">
          {inspection.noteTypes
            .map((type) =>
              type.kind === 'cloze' ? `${type.name} (${t('import.cloze')})` : type.name,
            )
            .join(' · ')}
        </span>
      </div>
      {inspection.alreadyHere > 0 && (
        <p className="text-ink-2">{t('import.alreadyHere', { count: inspection.alreadyHere })}</p>
      )}
      <p className="text-ink-2">
        {inspection.scheduler === 'fsrs' ? t('import.usedFsrs') : t('import.usedSm2')}
      </p>
      <div className="flex flex-col gap-1">
        <span className="text-[12px] font-medium tracking-[0.04em] text-ink-4 uppercase">
          {t('import.notKept')}
        </span>
        <ul className="list-disc ps-5 text-ink-3">
          {inspection.decks.some((deck) => deck.filtered) && <li>{t('import.notKeptFiltered')}</li>}
          <li>{t('import.notKeptRollover')}</li>
        </ul>
      </div>
      <p className="rounded-lg bg-brand-soft px-3 py-2.5 text-[13px] text-ink-2">
        {t('import.dueWarning')}
      </p>
    </div>
  )
}

function ChooseDecks({
  inspection,
  onImport,
  onBack,
}: {
  inspection: Inspection
  onImport: (sourceDecks: number[]) => void
  onBack: () => void
}) {
  const t = useT()
  const format = useFormat()
  const decks = inspection.decks
    .filter((deck) => !deck.filtered)
    .toSorted((a, b) => a.path.join('::').localeCompare(b.path.join('::')))
  const [chosen, setChosen] = useState<ReadonlySet<number>>(
    () => new Set(decks.filter((deck) => deck.cards > 0).map((deck) => deck.sourceId)),
  )
  // Lower-cased paths: an imported deck named the same merges into it.
  const here = useQuery('deck.list', undefined)
  const paths = new Map<string, string>()
  const walk = (nodes: readonly DeckNode[]) => {
    for (const node of nodes) {
      paths.set(node.path.toLowerCase(), node.path)
      walk(node.children)
    }
  }
  walk(here ?? [])
  const cards = decks
    .filter((deck) => chosen.has(deck.sourceId))
    .reduce((sum, deck) => sum + deck.cards, 0)
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col rounded-lg border border-line">
        {decks.map((deck) => {
          const depth = deck.path.length - 1
          const merges = paths.get(deck.path.map(importedDeckName).join('::').toLowerCase())
          return (
            <li key={deck.sourceId} className="border-b border-line-soft last:border-b-0">
              <label
                className="flex cursor-pointer items-center gap-2.5 py-2 pe-3"
                style={{ paddingInlineStart: 12 + depth * 18 }}
              >
                <Checkbox
                  checked={chosen.has(deck.sourceId)}
                  onCheckedChange={(on) =>
                    setChosen((current) => {
                      const next = new Set(current)
                      if (on === true) next.add(deck.sourceId)
                      else next.delete(deck.sourceId)
                      return next
                    })
                  }
                />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span dir="auto" className="truncate text-[13.5px]">
                    {deck.path.at(-1)}
                  </span>
                  {merges && (
                    <span dir="auto" className="text-[12px] text-ink-4">
                      {t('import.merges', { deck: merges })}
                    </span>
                  )}
                </span>
                <span className="font-mono text-[12px] text-ink-4">
                  {format.number(deck.cards)}
                </span>
              </label>
            </li>
          )
        })}
      </ul>
      <DialogFooter>
        <Button variant="ghost" onClick={onBack}>
          {t('import.back')}
        </Button>
        <Button disabled={chosen.size === 0} onClick={() => onImport([...chosen])}>
          {t('import.importCards', { count: cards })}
        </Button>
      </DialogFooter>
    </div>
  )
}

function Done({ importId, onClose }: { importId: string; onClose: () => void }) {
  const t = useT()
  const format = useFormat()
  const run = useRun()
  const row = useQuery('import.get', { importId })
  if (!row) return null
  const { done, created } = row
  const figures: { key: string; count: number; label: MessageKey; icon: ReactNode }[] = [
    { key: 'decks', count: created.decks.length, label: 'import.figureDecks', icon: <Layers /> },
    { key: 'notes', count: done.notes, label: 'import.figureNotes', icon: <StickyNote /> },
    {
      key: 'cards',
      count: done.cards,
      label: 'import.figureCards',
      icon: <RectangleVertical />,
    },
    { key: 'reviews', count: done.reviews, label: 'import.figureReviews', icon: <History /> },
    { key: 'media', count: done.media, label: 'import.figureMedia', icon: <ImageIcon /> },
  ]
  return (
    <div className="flex flex-col gap-4 text-[13.5px]">
      <p className="flex items-center gap-2 font-medium text-green">
        <Check className="size-4" />
        {t('import.finished', { name: row.name })}
      </p>
      <dl className="flex flex-col rounded-lg border border-line-soft bg-pane">
        {figures.map((figure) => (
          <div
            key={figure.key}
            className="flex items-center gap-2.5 border-b border-line-soft px-3 py-2 last:border-b-0"
          >
            <dt className="flex min-w-0 flex-1 items-center gap-2.5 text-ink-2 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-ink-4">
              {figure.icon}
              {t(figure.label, { count: figure.count })}
            </dt>
            <dd className="font-mono text-[14px] font-medium text-ink-1">
              {format.number(figure.count)}
            </dd>
          </div>
        ))}
      </dl>
      <DialogFooter>
        <Button variant="ghost" onClick={onClose}>
          {t('import.done')}
        </Button>
        <Button
          onClick={() => {
            onClose()
            run('nav.decks.open')
          }}
        >
          {t('import.goToDecks')}
        </Button>
      </DialogFooter>
    </div>
  )
}

export function useAbortImport() {
  const { bus } = useDevice()
  const [busy, setBusy] = useState<string | null>(null)
  return {
    busy,
    abort: async (importId: string) => {
      setBusy(importId)
      try {
        await abortImport(bus, importId)
      } finally {
        setBusy(null)
      }
    },
  }
}
