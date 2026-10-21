import { cssVariables, themeOf, type ThemeMode } from '@keiko/tokens'
import { Button } from '@keiko/ui-web/components/button'
import { Input } from '@keiko/ui-web/components/input'
import { Popover, PopoverContent, PopoverTrigger } from '@keiko/ui-web/components/popover'
import { clozeFieldNames, type NoteType } from '@keiko/core'
import { cn } from 'cn'
import { ChevronDown, ChevronLeft, ChevronRight, Moon, Shuffle, Sun } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useT } from '@/lib/language'
import { useMedia } from '@/lib/media'
import { useLastAnswer, useQuery } from '@/lib/read'
import { ThemeContext, useChosenThemes, useTheme } from '@/theme/theme'
import {
  devicePlatform,
  Face,
  renderFaces,
  type FaceSource,
  type Platform,
} from '@/components/CardFace'
import { Segmented } from '@/components/SettingRow'

/** The scope a preview's styles are kept to. */
const SCOPE = 'note-type-preview'
/** Cards the picker lists before a search: the others are found by searching. */
const PICKER_CARDS = 20
/** How long typing pauses before the picker searches. */
const SEARCH_DELAY = 200

/** A picture for a sample note: a striped box with a picture mark, in the theme's greys. */
const SAMPLE_PICTURE =
  'data:image/svg+xml,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="130" viewBox="0 0 220 130"><defs><pattern id="s" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="14" height="14" fill="#F3F3F0"/><rect width="7" height="14" fill="#EEEDEA"/></pattern></defs><rect width="220" height="130" rx="10" fill="url(#s)"/><g fill="none" stroke="#A3A3AB" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" transform="translate(97 52)"><rect x="0" y="2" width="26" height="20" rx="3"/><circle cx="8" cy="9" r="2.2"/><path d="M26 18l-7-7-11 11"/></g></svg>`,
  )

/** A short tone for a sample note's sound: a WAV made here, 0.4 s of 660 Hz, fading out. */
function sampleSound(): string {
  const rate = 8000
  const samples = Math.round(rate * 0.4)
  const bytes = new Uint8Array(44 + samples)
  const view = new DataView(bytes.buffer)
  const text = (at: number, value: string) =>
    [...value].forEach((char, i) => view.setUint8(at + i, char.charCodeAt(0)))
  text(0, 'RIFF')
  view.setUint32(4, 36 + samples, true)
  text(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, rate, true)
  view.setUint32(28, rate, true)
  view.setUint16(32, 1, true)
  view.setUint16(34, 8, true)
  text(36, 'data')
  view.setUint32(40, samples, true)
  for (let i = 0; i < samples; i++) {
    const fade = 1 - i / samples
    view.setUint8(44 + i, 128 + Math.round(60 * fade * Math.sin((2 * Math.PI * 660 * i) / rate)))
  }
  return `data:audio/wav;base64,${btoa(String.fromCharCode(...bytes))}`
}

const PICTURE_FIELD = /image|picture|photo|img|diagram|drawing|stroke|figure/i
const SOUND_FIELD = /audio|sound|voice|pronunciation|recording/i

/**
 * A note filled with sample words, a picture where a field's name says so, and a sound likewise:
 * what a note type with no notes previews.
 */
function sampleNote(noteType: NoteType, word: (field: string) => string): FaceSource['note'] {
  // A cloze type's deletions go in the fields its template reads them from (as `cardSlots` does),
  // its first field while the template names none.
  const clozed = new Set(
    noteType.kind === 'cloze' && noteType.templates[0]
      ? clozeFieldNames(noteType.templates[0].front)
      : [],
  )
  const clozeField = (field: NoteType['fields'][number]) =>
    noteType.kind === 'cloze' &&
    (clozed.size > 0 ? clozed.has(field.name) : field === noteType.fields[0])
  const fields: Record<string, string> = {}
  for (const field of noteType.fields) {
    fields[field.id] = PICTURE_FIELD.test(field.name)
      ? '<img src="keiko-sample-picture.svg">'
      : SOUND_FIELD.test(field.name)
        ? '[sound:keiko-sample-sound.wav]'
        : clozeField(field)
          ? `${word(field.name)} {{c1::${word('cloze')}}}`
          : word(field.name)
  }
  return { fields, tags: [] }
}

/**
 * The preview beside a note type's editor (08i): any card of the note type, picked by searching its
 * fields or stepping through them, drawn from the templates being edited (saved or not), on a theme
 * of its own; with no notes yet, a sample note.
 */
export function NoteTypePreview({
  noteType,
  templateId,
  notes,
  side,
  onSide,
  className,
}: {
  /** The note type as edited: its unsaved templates and styling too. */
  noteType: NoteType
  /** The template being edited: the preview shows one of its cards. */
  templateId: string
  /** How many notes use the type: none, and a sample note shows. */
  notes: number
  side: 'front' | 'back'
  onSide: (side: 'front' | 'back') => void
  className?: string
}) {
  const t = useT()
  const appTheme = useTheme()
  // The preview's sides: the light theme and the dark one the app switches between.
  const chosen = useChosenThemes()
  const [theme, setTheme] = useState<ThemeMode>(appTheme)
  // The system the card shows as, for a note type's platform styles (`.mac .japanese`).
  const [platform, setPlatform] = useState<Platform>(devicePlatform)
  const [query, setQuery] = useState('')
  const [searched, setSearched] = useState('')
  const [picking, setPicking] = useState(false)
  // The note the card shown comes from, in the type's order: a card is read one at a time.
  const [at, setAt] = useState(0)
  const slot = noteType.kind === 'cloze' ? undefined : templateId
  const base = { noteTypeId: noteType.id, ...(slot ? { slot } : {}) }
  // The card shown stays until the next one is read: stepping doesn't blink.
  const shown = useLastAnswer(
    useQuery('noteType.card.list', notes > 0 ? { ...base, offset: at, limit: 1 } : null),
  )
  const current = shown?.cards[0]
  // Past the last note with such a card: back to the first.
  useEffect(() => {
    if (shown && !current && at > 0) setAt(0)
  }, [shown, current, at])
  // The picker: the first cards, the others found by searching their fields (as typing pauses).
  useEffect(() => {
    const timer = setTimeout(() => setSearched(query.trim()), SEARCH_DELAY)
    return () => clearTimeout(timer)
  }, [query])
  const list = useQuery(
    'noteType.card.list',
    picking ? { ...base, ...(searched ? { query: searched } : {}), limit: PICKER_CARDS } : null,
  )
  const face = useLastAnswer(useQuery('card.face.get', current ? { cardId: current.cardId } : null))
  const { resolve, version } = useMedia()
  const playLabel = t('card.playSound')
  // No notes, or none with a card of this template yet: a sample note shows it.
  const sample = notes === 0 || (shown !== undefined && !current && at === 0)
  const [sound] = useState(sampleSound)

  const faces = useMemo(() => {
    const media = (name: string) =>
      name === 'keiko-sample-picture.svg'
        ? SAMPLE_PICTURE
        : name === 'keiko-sample-sound.wav'
          ? sound
          : resolve(name)
    const source: FaceSource | null =
      face && !sample
        ? { ...face, noteType }
        : sample
          ? {
              card: { slot: noteType.kind === 'cloze' ? 'c1' : templateId, flag: null },
              note: sampleNote(noteType, (field) => t('noteTypes.sampleWord', { field })),
              noteType,
              deckPath: noteType.name,
            }
          : null
    if (!source) return null
    try {
      return renderFaces(source, SCOPE, media, playLabel)
    } catch {
      // A template that doesn't parse yet (typing `{{#Fie`): the preview waits for it.
      return null
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- `resolve` reads what `version` counts
  }, [face, sample, noteType, templateId, playLabel, version, sound])

  const here = current?.index ?? at
  // Past the ends, round to the other: after the last, the first (above); before the first, the last.
  const step = (by: number) => setAt(by < 0 ? (here === 0 ? notes - 1 : here - 1) : here + 1)
  const shuffle = () => {
    if (notes < 2) return
    let next = here
    while (next === here) next = Math.floor(Math.random() * notes)
    setAt(next)
  }
  const templateName =
    noteType.kind === 'cloze'
      ? (current?.template ?? 'C1')
      : (noteType.templates.find((template) => template.id === templateId)?.name ?? '')

  return (
    <aside
      className={cn(
        'flex flex-col overflow-hidden rounded-xl border border-line bg-surface',
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-2.5 border-b border-line-soft px-4 py-3">
        <span className="text-[12px] font-medium tracking-[0.04em] text-ink-4 uppercase">
          {t('noteTypes.preview')}
        </span>
        <span className="ms-auto flex flex-wrap gap-2">
          <Segmented
            label={t('noteTypes.side')}
            value={side}
            options={[
              { value: 'front', label: t('noteTypes.front') },
              { value: 'back', label: t('noteTypes.back') },
            ]}
            onChange={onSide}
          />
          <Segmented
            label={t('noteTypes.previewTheme')}
            value={theme}
            options={[
              { value: 'light', label: t('noteTypes.light') },
              { value: 'dark', label: t('noteTypes.dark') },
            ]}
            onChange={setTheme}
          />
        </span>
      </div>
      {sample && (
        <div className="flex items-center gap-2 border-b border-line-soft bg-pane/60 px-4 py-2.5">
          <span className="rounded-md bg-brand-soft px-1.5 py-0.5 text-[10.5px] font-semibold tracking-[0.04em] text-brand-text uppercase">
            {t('noteTypes.sample')}
          </span>
          <span className="text-[12.5px] text-ink-3">
            {t(notes === 0 ? 'noteTypes.sampleBody' : 'noteTypes.sampleNoCard')}
          </span>
        </div>
      )}
      {notes > 0 && (
        <div className="flex gap-1.5 px-4 pt-3">
          <Popover open={picking} onOpenChange={setPicking}>
            <PopoverTrigger asChild>
              <button
                type="button"
                className="flex h-10 min-w-0 flex-1 items-center gap-2.5 rounded-lg border border-line bg-surface px-3 text-start hover:bg-pane"
              >
                <span className="flex min-w-0 flex-1 flex-col leading-tight">
                  <span dir="auto" className="truncate text-[13px] font-medium">
                    {current?.label || '…'}
                  </span>
                  <span className="truncate text-[11.5px] text-ink-4">
                    {current ? current.template : ''}
                  </span>
                </span>
                <ChevronDown className="size-3.5 text-ink-4" />
              </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-[360px] p-0">
              <div className="border-b border-line-soft p-2">
                <Input
                  autoFocus
                  value={query}
                  placeholder={t('noteTypes.searchCards')}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </div>
              <div className="max-h-[300px] overflow-y-auto py-1">
                {(list?.cards ?? []).map((card) => (
                  <button
                    key={card.cardId}
                    type="button"
                    className={cn(
                      'flex w-full flex-col px-3 py-1.5 text-start hover:bg-pane',
                      card.cardId === current?.cardId && 'bg-brand-soft',
                    )}
                    onClick={() => {
                      setAt(card.index)
                      setPicking(false)
                    }}
                  >
                    <span dir="auto" className="truncate text-[13px]">
                      {card.label || '…'}
                    </span>
                    <span className="text-[11.5px] text-ink-4">{card.template}</span>
                  </button>
                ))}
                {list && list.cards.length === 0 && (
                  <p className="px-3 py-3 text-[12.5px] text-ink-4">{t('noteTypes.noCardMatch')}</p>
                )}
                {list?.more && !searched && (
                  <p className="px-3 py-2 text-[12px] text-ink-4">{t('noteTypes.searchForMore')}</p>
                )}
              </div>
            </PopoverContent>
          </Popover>
          <Button
            variant="outline"
            size="icon"
            className="size-10"
            aria-label={t('noteTypes.previous')}
            onClick={() => step(-1)}
          >
            <ChevronLeft className="rtl:-scale-x-100" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="size-10"
            aria-label={t('noteTypes.next')}
            onClick={() => step(1)}
          >
            <ChevronRight className="rtl:-scale-x-100" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="size-10"
            aria-label={t('noteTypes.shuffle')}
            onClick={shuffle}
          >
            <Shuffle />
          </Button>
        </div>
      )}
      <ThemeContext.Provider value={theme}>
        <div
          data-theme={theme}
          style={cssVariables(themeOf(chosen?.[theme] ?? ''))}
          className="m-4 flex min-h-[380px] flex-col gap-4 rounded-2xl border border-line bg-review-card px-6 pt-5 pb-7 text-ink-1"
        >
          <span className="flex items-center gap-1.5 text-[11.5px] text-ink-4">
            {theme === 'dark' ? <Moon className="size-3" /> : <Sun className="size-3" />}
            <span dir="auto">
              {noteType.name} · {templateName}
            </span>
          </span>
          {faces &&
            (side === 'front' ? (
              <Face html={faces.front} scope={SCOPE} css={faces.css} platform={platform} fill />
            ) : faces.whole ? (
              <Face html={faces.back} scope={SCOPE} css={faces.css} platform={platform} fill />
            ) : (
              <>
                <Face html={faces.front} scope={SCOPE} css={faces.css} platform={platform} />
                <hr className="border-line" />
                <Face html={faces.back} scope={SCOPE} css={faces.css} platform={platform} fill />
              </>
            ))}
        </div>
      </ThemeContext.Provider>
      <div className="flex justify-center px-4 pb-4">
        <Segmented
          label={t('noteTypes.platform')}
          value={platform}
          options={[
            { value: 'win', label: t('noteTypes.platform.win') },
            { value: 'mac', label: t('noteTypes.platform.mac') },
            { value: 'linux', label: t('noteTypes.platform.linux') },
            { value: 'mobile', label: t('noteTypes.platform.mobile') },
          ]}
          onChange={setPlatform}
        />
      </div>
    </aside>
  )
}
