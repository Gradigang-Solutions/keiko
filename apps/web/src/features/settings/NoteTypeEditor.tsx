import type { NoteType } from '@keiko/core'
import { clozeFieldNames, templateFieldNames } from '@keiko/core'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@keiko/ui-web/components/alert-dialog'
import { Button } from '@keiko/ui-web/components/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@keiko/ui-web/components/dropdown-menu'
import { Input } from '@keiko/ui-web/components/input'
import { toast } from '@keiko/ui-web/components/sonner'
import { Switch } from '@keiko/ui-web/components/switch'
import { Tooltip, TooltipContent, TooltipTrigger } from '@keiko/ui-web/components/tooltip'
import { cn } from 'cn'
import {
  ArrowLeft,
  Braces,
  Copy,
  GripVertical,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'
import { PhoneBar } from '@/components/PhoneBar'
import { useQuery } from '@/lib/read'
import { NoteTypePreview } from './NoteTypePreview'
import { NewNoteTypeDialog } from './NoteTypes'
import { Group, GroupBox, GroupHeading } from './rows'
import { Row, Segmented } from '@/components/SettingRow'
import { formatCode } from './formatCode'
import { TemplateCode, type TemplateCodeHandle } from './TemplateCode'

type Side = 'front' | 'back' | 'styling'
/** Unsaved edits: templates' faces by template id, and the styling. */
interface Draft {
  templates: Record<string, { front: string; back: string }>
  css: string
}

const draftOf = (type: NoteType): Draft => ({
  templates: Object.fromEntries(
    type.templates.map((template) => [template.id, { front: template.front, back: template.back }]),
  ),
  css: type.css,
})

/** The fields a template's face shows, cloze ones included. */
const names = (face: string) => [...templateFieldNames(face), ...clozeFieldNames(face)]

/** How long typing pauses before the effect of saving is asked again. */
const EFFECT_DELAY = 400

/**
 * A note type's page (08i, `nav.noteType.open`): its card templates (front, back and styling,
 * saved together with Save, the effect said first) beside a preview of any of its cards; its
 * fields and colours, which change at once; and deleting it once no note uses it. On a phone, Edit
 * and Preview take turns.
 */
export function NoteTypeEditor({ noteTypeId }: { noteTypeId: string }) {
  const t = useT()
  const format = useFormat()
  const phone = usePhone()
  const device = useDevice()
  const { bus } = device
  const type = useQuery('noteType.get', { noteTypeId })
  const [draft, setDraft] = useState<Draft | null>(null)
  const [templateId, setTemplateId] = useState<string | null>(null)
  const [side, setSide] = useState<Side>('front')
  const [previewSide, setPreviewSide] = useState<'front' | 'back'>('front')
  const [pane, setPane] = useState<'edit' | 'preview'>('edit')
  const [effect, setEffect] = useState<{ added: number; removed: number } | { error: string }>()
  const [saving, setSaving] = useState(false)
  const [dialog, setDialog] = useState<
    | { kind: 'rename' | 'duplicate' | 'delete' | 'addCard' | 'addField' }
    | { kind: 'renameCard' | 'removeCard'; templateId: string }
    | { kind: 'renameField' | 'removeField'; field: string }
    | null
  >(null)
  const code = useRef<TemplateCodeHandle>(null)

  // The saved note type, taken in as the draft when nothing is edited (a change from elsewhere).
  const saved = type ? draftOf(type) : null
  const edited = draft ?? saved
  const dirty = Boolean(draft && saved && JSON.stringify(draft) !== JSON.stringify(saved))
  useEffect(() => {
    if (draft && saved && JSON.stringify(draft) === JSON.stringify(saved)) setDraft(null)
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- by value
  }, [JSON.stringify(saved)])
  const active =
    type?.templates.find((template) => template.id === templateId) ?? type?.templates[0] ?? null

  // What saving would do: the templates and styling as edited, run in a rolled-back transaction.
  const changes =
    type && draft
      ? {
          noteTypeId,
          ...(draft.css === type.css ? {} : { css: draft.css }),
          templates: type.templates
            .filter((template) => {
              const face = draft.templates[template.id]!
              return face.front !== template.front || face.back !== template.back
            })
            .map((template) => ({ template: template.name, ...draft.templates[template.id]! })),
        }
      : null
  const changesKey = JSON.stringify(changes)
  useEffect(() => {
    if (!changes || !dirty) {
      setEffect(undefined)
      return
    }
    let live = true
    const timer = setTimeout(() => {
      device
        .previewCards('noteType.update', changes)
        .then((counts) => live && setEffect(counts))
        .catch((error: unknown) => {
          if (live) setEffect({ error: error instanceof Error ? error.message : String(error) })
        })
    }, EFFECT_DELAY)
    return () => {
      live = false
      clearTimeout(timer)
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- by value (`changesKey`)
  }, [changesKey, dirty])

  if (type === undefined) return null
  if (!edited || !active) return null

  const preview: NoteType = {
    ...type,
    css: edited.css,
    templates: type.templates.map((template) => ({
      ...template,
      ...edited.templates[template.id],
    })),
  }
  const editTemplate = (next: string) => {
    const base = draft ?? saved!
    if (side === 'styling') setDraft({ ...base, css: next })
    else {
      const face = { ...base.templates[active.id]!, [side]: next }
      setDraft({ ...base, templates: { ...base.templates, [active.id]: face } })
    }
  }
  const run = (execute: () => Promise<unknown>) =>
    void execute().catch((error: unknown) => reportFailure(t, error))
  const save = async () => {
    if (!changes) return
    setSaving(true)
    try {
      await bus.execute('noteType.update', changes)
      setDraft(null)
    } catch (error) {
      reportFailure(t, error)
    } finally {
      setSaving(false)
    }
  }

  // How many cards the edited templates make now: they change how they look.
  const changedCards =
    type.kind === 'cloze'
      ? (type.cards['cloze'] ?? 0)
      : changes?.css !== undefined
        ? Object.values(type.cards).reduce((sum, count) => sum + count, 0)
        : type.templates
            .filter((template) => changes?.templates.some((c) => c.template === template.name))
            .reduce((sum, template) => sum + (type.cards[template.id] ?? 0), 0)
  const effectText =
    effect === undefined
      ? t('noteTypes.checking')
      : 'error' in effect
        ? effect.error
        : [
            t('noteTypes.effectLook', { count: changedCards, shown: format.number(changedCards) }),
            effect.added > 0
              ? t('noteTypes.effectAdds', {
                  count: effect.added,
                  shown: format.number(effect.added),
                })
              : null,
            effect.removed > 0
              ? t('noteTypes.effectRemoves', {
                  count: effect.removed,
                  shown: format.number(effect.removed),
                })
              : null,
          ]
            .filter(Boolean)
            .join(' ')
  const refused = effect !== undefined && 'error' in effect

  /** Where each template shows a field: "Recognition (back)". */
  const shownOn = (field: string) => {
    const places: string[] = []
    for (const template of type.templates) {
      if (names(template.front).includes(field)) {
        places.push(t('noteTypes.place', { card: template.name, side: t('noteTypes.frontLower') }))
      }
      if (names(template.back).includes(field)) {
        places.push(t('noteTypes.place', { card: template.name, side: t('noteTypes.backLower') }))
      }
    }
    return places.length > 0
      ? t('noteTypes.shownOn', { places: places.join(', ') })
      : t('noteTypes.shownNowhere')
  }
  const fieldShown = (field: string) =>
    type.templates.some((template) =>
      [template.front, template.back].some((face) => names(face).includes(field)),
    )

  const value = side === 'styling' ? edited.css : (edited.templates[active.id]?.[side] ?? '')
  const insert = [
    ...type.fields.map((field) => field.name),
    ...(side === 'back' ? ['FrontSide'] : []),
    'Tags',
  ]

  // Its heading sits apart on a wide screen, above the box and the preview, so both start level.
  const cardsHeading = (
    <GroupHeading title={t('noteTypes.cards')} caption={t('noteTypes.cardsCaption')} />
  )
  const cardsBox = (
    <GroupBox>
      <div className="flex items-center gap-4 overflow-x-auto border-b border-line-soft px-4 sm:px-5">
        {type.templates.map((template, i) => (
          <button
            key={template.id}
            type="button"
            className={cn(
              'flex h-10 shrink-0 items-center gap-1.5 border-b-2 text-[13.5px]',
              template.id === active.id
                ? 'border-brand font-medium text-ink-1'
                : 'border-transparent text-ink-3 hover:text-ink-1',
            )}
            onClick={() => setTemplateId(template.id)}
          >
            <span className="font-mono text-[11px] text-ink-4">{i + 1}</span>
            <span dir="auto">{template.name}</span>
          </button>
        ))}
        {type.kind === 'normal' && (
          <button
            type="button"
            className="flex h-10 shrink-0 items-center gap-1 text-[13px] text-brand-text"
            onClick={() => setDialog({ kind: 'addCard' })}
          >
            <Plus className="size-3.5" />
            {t('noteTypes.addCard')}
          </button>
        )}
        <span className="ms-auto" />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label={t('noteTypes.cardMenu')}>
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              onSelect={() => setDialog({ kind: 'renameCard', templateId: active.id })}
            >
              <Pencil />
              {t('noteTypes.renameCard')}
            </DropdownMenuItem>
            {type.templates.length > 1 && (
              <DropdownMenuItem
                variant="destructive"
                onSelect={() => setDialog({ kind: 'removeCard', templateId: active.id })}
              >
                <Trash2 />
                {t('noteTypes.removeCard')}
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div className="flex flex-wrap items-center gap-2.5 px-4 py-2.5 sm:px-5">
        <Segmented
          label={t('noteTypes.side')}
          value={side}
          options={[
            { value: 'front', label: t('noteTypes.front') },
            { value: 'back', label: t('noteTypes.back') },
            { value: 'styling', label: t('noteTypes.styling') },
          ]}
          onChange={(next) => {
            setSide(next)
            if (next !== 'styling') setPreviewSide(next)
          }}
        />
        <div className="ms-auto flex items-center gap-2">
          {!phone && side !== 'styling' && (
            <span className="text-[12px] text-ink-4">{t('noteTypes.templateLanguage')}</span>
          )}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                aria-label={t('noteTypes.format')}
                onClick={() =>
                  void formatCode(value, side === 'styling' ? 'css' : 'html')
                    .then((formatted) => code.current?.replace(formatted))
                    .catch((error: unknown) => {
                      // Code Prettier can't parse (common in Anki's templates) is still indented by
                      // its structure; the toast says what Prettier found wrong, and where (its
                      // first line, not the code frame).
                      code.current?.reindent()
                      toast(t('noteTypes.formatFailed'), {
                        description: String(error instanceof Error ? error.message : error).split(
                          '\n',
                        )[0],
                      })
                    })
                }
              >
                <Braces />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{t('noteTypes.format')}</TooltipContent>
          </Tooltip>
        </div>
      </div>
      <div className="border-t border-line-soft">
        <TemplateCode
          ref={code}
          value={value}
          language={side === 'styling' ? 'css' : 'html'}
          label={`${active.name} · ${t(`noteTypes.${side}`)}`}
          onChange={editTemplate}
        />
      </div>
      {side !== 'styling' && (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-line-soft px-4 py-2.5 sm:px-5">
          <span className="me-1 shrink-0 text-[12px] text-ink-4">{t('noteTypes.insert')}</span>
          {insert.map((name) => (
            <button
              key={name}
              type="button"
              className="h-6 shrink-0 rounded-md border border-line bg-surface px-2 font-mono text-[11.5px] text-ink-2 hover:bg-pane"
              onClick={() => code.current?.insert(`{{${name}}}`)}
            >
              {name}
            </button>
          ))}
        </div>
      )}
      <div
        className={cn(
          'flex flex-wrap items-center gap-2.5 border-t border-line px-4 py-3 sm:px-5',
          dirty && 'bg-amber/5',
        )}
      >
        {dirty ? (
          <>
            <span className="rounded-md bg-warn-tint px-1.5 py-0.5 text-[10.5px] font-semibold tracking-[0.04em] text-amber uppercase">
              {t('noteTypes.notSaved')}
            </span>
            <span
              className={cn(
                'min-w-0 flex-[1_1_220px] text-[13px]',
                refused ? 'text-red' : 'text-ink-2',
              )}
            >
              {effectText}
            </span>
            <Button variant="ghost" onClick={() => setDraft(null)}>
              {t('noteTypes.discard')}
            </Button>
            <Button
              disabled={saving || refused || effect === undefined}
              onClick={() => void save()}
            >
              {t('noteTypes.save')}
            </Button>
          </>
        ) : (
          <>
            <span className="min-w-0 flex-1 text-[12.5px] text-ink-4">
              {t('noteTypes.saveHint')}
            </span>
            <Button disabled>{t('noteTypes.save')}</Button>
          </>
        )}
      </div>
    </GroupBox>
  )

  const fields = (
    <Group title={t('noteTypes.fields')} caption={t('noteTypes.fieldsCaption')}>
      {type.fields.map((field, index) => (
        <div
          key={field.id}
          draggable={!phone}
          className="flex items-center gap-2.5 border-b border-line-soft py-2.5 ps-3 pe-3 last:border-b-0 sm:pe-4"
          onDragStart={(event) => event.dataTransfer.setData('text/x-keiko-field', field.name)}
          onDragOver={(event) => {
            if (event.dataTransfer.types.includes('text/x-keiko-field')) event.preventDefault()
          }}
          onDrop={(event) => {
            const name = event.dataTransfer.getData('text/x-keiko-field')
            if (!name || name === field.name) return
            event.preventDefault()
            run(() => bus.execute('noteType.field.move', { noteTypeId, field: name, index }))
          }}
        >
          {!phone && <GripVertical className="size-4 shrink-0 cursor-grab text-muted" />}
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span dir="auto" className="text-[13.5px] font-medium">
              {field.name}
            </span>
            <span className="text-[12px] text-ink-4">{shownOn(field.name)}</span>
          </span>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('noteTypes.renameField')}
            onClick={() => setDialog({ kind: 'renameField', field: field.name })}
          >
            <Pencil />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('noteTypes.removeField')}
            title={fieldShown(field.name) ? t('noteTypes.fieldInUse') : undefined}
            disabled={fieldShown(field.name) || type.fields.length === 1}
            onClick={() => setDialog({ kind: 'removeField', field: field.name })}
          >
            <Trash2 />
          </Button>
        </div>
      ))}
      <button
        type="button"
        className="flex w-full items-center gap-2 px-4 py-3 text-[13.5px] text-brand-text hover:bg-pane sm:px-5"
        onClick={() => setDialog({ kind: 'addField' })}
      >
        <Plus className="size-4" />
        {t('noteTypes.addField')}
      </button>
    </Group>
  )

  const colors = type.colors ?? {}
  const colorRow = (key: 'paper' | 'text' | 'drawings') => (
    <Row
      key={key}
      label={t(`noteTypes.colors.${key}`)}
      description={t(`noteTypes.colors.${key}Body`)}
      htmlFor={`colors-${key}`}
    >
      <Switch
        id={`colors-${key}`}
        checked={colors[key] !== false}
        onCheckedChange={(on) =>
          run(() => bus.execute('noteType.update', { noteTypeId, colors: { [key]: on } }))
        }
      />
    </Row>
  )
  const colours = (
    <Group title={t('noteTypes.colors')} caption={t('noteTypes.colorsCaption')}>
      {colorRow('paper')}
      {colorRow('text')}
      {colorRow('drawings')}
    </Group>
  )

  // Its cards' sounds: as Review's setting says on each device, or never.
  const review = (
    <Group title={t('settings.review')}>
      <Row label={t('settings.autoplayAudio')} description={t('noteTypes.autoplayBody')}>
        <Segmented
          label={t('settings.autoplayAudio')}
          value={type.autoplay === false ? 'off' : 'setting'}
          options={[
            { value: 'setting', label: t('noteTypes.autoplay.setting') },
            { value: 'off', label: t('noteTypes.autoplay.off') },
          ]}
          onChange={(next) =>
            run(() => bus.execute('noteType.update', { noteTypeId, autoplay: next === 'setting' }))
          }
        />
      </Row>
    </Group>
  )

  const danger = (
    <Group title={t('settings.group.danger')} tone="danger">
      <Row
        label={t('noteTypes.delete')}
        description={
          type.notes > 0
            ? t('noteTypes.deleteInUse', { count: type.notes, shown: format.number(type.notes) })
            : t('noteTypes.deleteBody')
        }
      >
        <Button
          variant="outline"
          size="sm"
          className="border-red/40 text-red hover:bg-red/5"
          disabled={type.notes > 0}
          onClick={() => setDialog({ kind: 'delete' })}
        >
          {t('noteTypes.deleteAction')}
        </Button>
      </Row>
    </Group>
  )

  const previewPanel = (
    <NoteTypePreview
      noteType={preview}
      templateId={active.id}
      notes={type.notes}
      side={previewSide}
      onSide={setPreviewSide}
    />
  )

  const backToList = () => run(() => bus.execute('nav.settings.open', { section: 'noteTypes' }))
  const header = (
    <div className="flex flex-col gap-2.5">
      {phone ? (
        <PhoneBar back={{ label: t('settings.noteTypes'), onBack: backToList }} />
      ) : (
        <button
          type="button"
          className="flex items-center gap-1 self-start text-[13px] text-ink-3 hover:text-ink-1"
          onClick={backToList}
        >
          <ArrowLeft className="size-3.5 rtl:-scale-x-100" />
          {t('settings.noteTypes')}
        </button>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <h1 dir="auto" className="font-serif text-[30px] leading-tight sm:text-[34px]">
          {type.name}
        </h1>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('noteTypes.rename')}
          onClick={() => setDialog({ kind: 'rename' })}
        >
          <Pencil />
        </Button>
        <span className="ms-auto flex gap-2">
          <Button variant="outline" onClick={() => setDialog({ kind: 'duplicate' })}>
            <Copy />
            {t('noteTypes.duplicate')}
          </Button>
        </span>
      </div>
      <span className="text-[13px] text-ink-4">
        {type.notes === 0
          ? t('noteTypes.noNotes')
          : t('settings.notesCount', { count: type.notes })}
      </span>
    </div>
  )

  return (
    <div className={cn('flex w-full flex-col gap-6 pb-24', phone && 'px-4 pt-4')}>
      {header}
      {phone && (
        <Segmented
          label={t('noteTypes.pane')}
          fill
          value={pane}
          options={[
            { value: 'edit', label: t('noteTypes.edit') },
            { value: 'preview', label: t('noteTypes.preview') },
          ]}
          onChange={setPane}
        />
      )}
      <div className="flex flex-col gap-2.5">
        {!phone && cardsHeading}
        <div className="flex flex-wrap items-start gap-6">
          {(!phone || pane === 'edit') && (
            <div className="flex min-w-0 flex-[1_1_520px] flex-col gap-7">
              {phone ? (
                <section className="flex flex-col gap-2.5">
                  {cardsHeading}
                  {cardsBox}
                </section>
              ) : (
                cardsBox
              )}
              {fields}
              {colours}
              {review}
              {danger}
            </div>
          )}
          {!phone && (
            <div className="sticky top-4 w-[440px] max-w-full shrink-0">{previewPanel}</div>
          )}
          {phone && pane === 'preview' && <div className="w-full">{previewPanel}</div>}
        </div>
      </div>
      <Dialogs
        dialog={dialog}
        type={type}
        onClose={() => setDialog(null)}
        onTemplate={setTemplateId}
      />
    </div>
  )
}

/** The page's dialogs: names asked for, and what can't be taken back confirmed. */
function Dialogs({
  dialog,
  type,
  onClose,
  onTemplate,
}: {
  dialog:
    | { kind: 'rename' | 'duplicate' | 'delete' | 'addCard' | 'addField' }
    | { kind: 'renameCard' | 'removeCard'; templateId: string }
    | { kind: 'renameField' | 'removeField'; field: string }
    | null
  type: NoteType & { notes: number; cards: Record<string, number> }
  onClose: () => void
  onTemplate: (templateId: string) => void
}) {
  const t = useT()
  const format = useFormat()
  const { bus } = useDevice()
  const noteTypeId = type.id
  if (!dialog) return null
  const done = (execute: () => Promise<unknown>) => async () => {
    try {
      await execute()
      onClose()
    } catch (error) {
      reportFailure(t, error)
    }
  }
  switch (dialog.kind) {
    case 'rename':
      return (
        <NameDialog
          title={t('noteTypes.renameTitle')}
          label={t('noteTypes.name')}
          initial={type.name}
          onClose={onClose}
          onSubmit={(name) => done(() => bus.execute('noteType.rename', { noteTypeId, name }))()}
        />
      )
    case 'duplicate':
      return (
        <NewNoteTypeDialog
          from={noteTypeId}
          onClose={onClose}
          onMade={(id) =>
            void bus.execute('nav.noteType.open', { noteTypeId: id }).catch(console.error)
          }
        />
      )
    case 'addCard':
      return (
        <NameDialog
          title={t('noteTypes.addCardTitle')}
          body={t('noteTypes.addCardBody')}
          label={t('noteTypes.cardName')}
          initial=""
          onClose={onClose}
          onSubmit={async (name) => {
            // A copy of the first card's template, to edit from.
            const first = type.templates[0]!
            await done(() =>
              bus.execute('noteType.template.add', {
                noteTypeId,
                name,
                front: first.front,
                back: first.back,
              }),
            )()
            const made = (await bus.query('noteType.get', { noteTypeId })).templates.find(
              (template) => template.name === name,
            )
            if (made) onTemplate(made.id)
          }}
        />
      )
    case 'renameCard': {
      const template = type.templates.find((each) => each.id === dialog.templateId)!
      return (
        <NameDialog
          title={t('noteTypes.renameCard')}
          label={t('noteTypes.cardName')}
          initial={template.name}
          onClose={onClose}
          onSubmit={(name) =>
            done(() =>
              bus.execute('noteType.update', {
                noteTypeId,
                templates: [{ template: template.name, name }],
              }),
            )()
          }
        />
      )
    }
    case 'addField':
      return (
        <NameDialog
          title={t('noteTypes.addField')}
          label={t('noteTypes.fieldName')}
          initial=""
          onClose={onClose}
          onSubmit={(name) => done(() => bus.execute('noteType.field.add', { noteTypeId, name }))()}
        />
      )
    case 'renameField':
      return (
        <NameDialog
          title={t('noteTypes.renameField')}
          body={t('noteTypes.renameFieldBody')}
          label={t('noteTypes.fieldName')}
          initial={dialog.field}
          onClose={onClose}
          onSubmit={(name) =>
            done(() =>
              bus.execute('noteType.field.rename', { noteTypeId, field: dialog.field, name }),
            )()
          }
        />
      )
    case 'removeField':
      return (
        <Confirm
          title={t('noteTypes.removeFieldTitle', { name: dialog.field })}
          body={t('noteTypes.removeFieldBody')}
          action={t('noteTypes.removeField')}
          onClose={onClose}
          onConfirm={done(() =>
            bus.execute(
              'noteType.field.remove',
              { noteTypeId, field: dialog.field },
              { confirmed: true },
            ),
          )}
        />
      )
    case 'removeCard': {
      const template = type.templates.find((each) => each.id === dialog.templateId)!
      const count = type.cards[template.id] ?? 0
      return (
        <Confirm
          title={t('noteTypes.removeCardTitle', { name: template.name })}
          body={t('noteTypes.removeCardBody', { count, shown: format.number(count) })}
          action={t('noteTypes.removeCard')}
          onClose={onClose}
          onConfirm={done(async () => {
            await bus.execute(
              'noteType.template.remove',
              { noteTypeId, template: template.name },
              { confirmed: true },
            )
            onTemplate(type.templates.find((each) => each.id !== template.id)!.id)
          })}
        />
      )
    }
    case 'delete':
      return (
        <Confirm
          title={t('noteTypes.deleteTitle', { name: type.name })}
          body={t('noteTypes.deleteConfirmBody')}
          action={t('noteTypes.delete')}
          onClose={onClose}
          onConfirm={done(async () => {
            await bus.execute('noteType.delete', { noteTypeId }, { confirmed: true })
            await bus.execute('nav.settings.open', { section: 'noteTypes' })
          })}
        />
      )
  }
}

/** Asks for a name: a note type's, a card template's or a field's. */
function NameDialog({
  title,
  body,
  label,
  initial,
  onClose,
  onSubmit,
}: {
  title: string
  body?: string
  label: string
  initial: string
  onClose: () => void
  onSubmit: (name: string) => Promise<void>
}) {
  const t = useT()
  const [name, setName] = useState(initial)
  const [busy, setBusy] = useState(false)
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {body && <DialogDescription>{body}</DialogDescription>}
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            if (!name.trim()) return
            setBusy(true)
            void onSubmit(name.trim()).finally(() => setBusy(false))
          }}
        >
          <Input
            autoFocus
            dir="auto"
            aria-label={label}
            placeholder={label}
            value={name}
            maxLength={100}
            onChange={(event) => setName(event.target.value)}
          />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              {t('dialog.cancel')}
            </Button>
            <Button type="submit" disabled={busy || !name.trim() || name.trim() === initial}>
              {t('noteTypes.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Confirms what deletes something. */
function Confirm({
  title,
  body,
  action,
  onClose,
  onConfirm,
}: {
  title: string
  body: string
  action: string
  onClose: () => void
  onConfirm: () => Promise<void>
}) {
  const t = useT()
  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{body}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('dialog.cancel')}</AlertDialogCancel>
          <AlertDialogAction
            className="bg-red text-on-red hover:bg-red/90"
            onClick={(event) => {
              event.preventDefault()
              void onConfirm()
            }}
          >
            {action}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
