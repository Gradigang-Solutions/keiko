import type { NoteType } from '@keiko/core'
import { clozeFieldNames, templateFieldNames } from '@keiko/core'
import { Confirm } from '@/components/Confirm'
import { Button } from '@keiko/ui-web/components/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@keiko/ui-web/components/dropdown-menu'
import { toast } from '@keiko/ui-web/components/sonner'
import { Switch } from '@keiko/ui-web/components/switch'
import { Tooltip, TooltipContent, TooltipTrigger } from '@keiko/ui-web/components/tooltip'
import { cn } from '@keiko/ui-web/lib/utils'
import { Braces, Copy, GripVertical, MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure, useRun } from '@/lib/errors'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'
import { PhoneBar } from '@/components/PhoneBar'
import { useQuery } from '@/lib/read'
import { NoteTypePreview } from './NoteTypePreview'
import { NewNoteTypeDialog } from './NoteTypes'
import { IconButton } from '@/components/buttons/IconButton'
import { TextLink } from '@/components/buttons/TextLink'
import { Pill } from '@/components/controls/Pill'
import { NameDialog } from '@/components/dialogs/NameDialog'
import { BackLink } from '@/components/page/BackLink'
import { PageHeader } from '@/components/page/PageHeader'
import { Panel } from '@/components/panel/Panel'
import { PanelColumn } from '@/components/panel/PanelColumn'
import { PanelRow } from '@/components/panel/PanelRow'
import { Section } from '@/components/panel/Section'
import { SettingsGroup } from '@/components/settings/SettingsGroup'
import { Row, Segmented } from '@/components/SettingRow'
import { formatCode } from './formatCode'
import { TemplateCode, type TemplateCodeHandle } from './TemplateCode'

type Side = 'front' | 'back' | 'styling'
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

const names = (face: string) => [...templateFieldNames(face), ...clozeFieldNames(face)]

const EFFECT_DELAY = 400

export function NoteTypeEditor({ noteTypeId }: { noteTypeId: string }) {
  const t = useT()
  const format = useFormat()
  const phone = usePhone()
  const device = useDevice()
  const run = useRun()
  const { bus } = device
  const type = useQuery('noteType.get', { noteTypeId })
  const [draft, setDraft] = useState<Draft | null>(null)
  const [templateId, setTemplateId] = useState<string | null>(null)
  const [side, setSide] = useState<Side>('front')
  const [previewSide, setPreviewSide] = useState<'front' | 'back'>('front')
  const [pane, setPane] = useState<'edit' | 'preview'>('edit')
  const [effect, setEffect] = useState<
    { added: number; removed: number; restyled: number } | { error: string }
  >()
  const [saving, setSaving] = useState(false)
  const [dialog, setDialog] = useState<
    | { kind: 'rename' | 'duplicate' | 'delete' | 'addCard' | 'addField' }
    | { kind: 'renameCard' | 'removeCard'; templateId: string }
    | { kind: 'renameField' | 'removeField'; field: string }
    | null
  >(null)
  const code = useRef<TemplateCodeHandle>(null)

  // Taken in as the draft when nothing is edited (a change from elsewhere).
  const saved = type ? draftOf(type) : null
  const edited = draft ?? saved
  const dirty = Boolean(draft && saved && JSON.stringify(draft) !== JSON.stringify(saved))
  useEffect(() => {
    if (draft && saved && JSON.stringify(draft) === JSON.stringify(saved)) setDraft(null)
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- by value
  }, [JSON.stringify(saved)])
  const active =
    type?.templates.find((template) => template.id === templateId) ?? type?.templates[0] ?? null

  // Run in a rolled-back transaction.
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
        .preview('noteType.update', changes)
        .then(({ result, cards }) => live && setEffect({ ...cards, restyled: result.restyled }))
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

  const effectText =
    effect === undefined
      ? t('noteTypes.checking')
      : 'error' in effect
        ? effect.error
        : [
            t('noteTypes.effectLook', {
              count: effect.restyled,
              shown: format.number(effect.restyled),
            }),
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

  const cardsBox = (
    <Panel clip="hidden">
      <div className="flex items-center gap-4 overflow-x-auto border-b border-line-soft px-4 sm:px-5">
        {type.templates.map((template, i) => (
          <button
            key={template.id}
            type="button"
            className={cn(
              'flex h-10 shrink-0 items-center gap-1.5 border-b-2 text-body',
              template.id === active.id
                ? 'border-brand font-medium text-ink-1'
                : 'border-transparent text-ink-3 hover:text-ink-1',
            )}
            onClick={() => setTemplateId(template.id)}
          >
            <span className="font-mono text-micro text-ink-4">{i + 1}</span>
            <span dir="auto">{template.name}</span>
          </button>
        ))}
        {type.kind === 'normal' && (
          <TextLink className="shrink-0" onClick={() => setDialog({ kind: 'addCard' })}>
            <Plus />
            {t('noteTypes.addCard')}
          </TextLink>
        )}
        <span className="ms-auto" />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <IconButton label={t('noteTypes.cardMenu')} size="lg" tone="normal">
              <MoreHorizontal />
            </IconButton>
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
            <span className="text-meta text-ink-4">{t('noteTypes.templateLanguage')}</span>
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
                      // Code Prettier can't parse (common in Anki's templates) is still indented;
                      // the toast gives Prettier's first line, not the code frame.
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
          <span className="me-1 shrink-0 text-meta text-ink-4">{t('noteTypes.insert')}</span>
          {insert.map((name) => (
            <button
              key={name}
              type="button"
              className="h-6 shrink-0 rounded-md border border-line bg-surface px-2 font-mono text-caption text-ink-2 hover:bg-pane"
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
            <Pill tone="warn" caps radius="md">
              {t('noteTypes.notSaved')}
            </Pill>
            <span
              className={cn(
                'min-w-0 flex-[1_1_220px] text-ui',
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
            <span className="min-w-0 flex-1 text-ui text-ink-4">{t('noteTypes.saveHint')}</span>
            <Button disabled>{t('noteTypes.save')}</Button>
          </>
        )}
      </div>
    </Panel>
  )

  const fields = (
    <SettingsGroup title={t('noteTypes.fields')} caption={t('noteTypes.fieldsCaption')}>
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
            run('noteType.field.move', { noteTypeId, field: name, index })
          }}
        >
          {!phone && <GripVertical className="size-4 shrink-0 cursor-grab text-muted" />}
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span dir="auto" className="text-body font-medium">
              {field.name}
            </span>
            <span className="text-meta text-ink-4">{shownOn(field.name)}</span>
          </span>
          <IconButton
            label={t('noteTypes.renameField')}
            size="lg"
            tone="normal"
            onClick={() => setDialog({ kind: 'renameField', field: field.name })}
          >
            <Pencil />
          </IconButton>
          <IconButton
            label={t('noteTypes.removeField')}
            size="lg"
            tone="normal"
            {...(fieldShown(field.name) ? { title: t('noteTypes.fieldInUse') } : {})}
            disabled={fieldShown(field.name) || type.fields.length === 1}
            onClick={() => setDialog({ kind: 'removeField', field: field.name })}
          >
            <Trash2 />
          </IconButton>
        </div>
      ))}
      <button
        type="button"
        className="flex w-full items-center gap-2 px-4 py-3 text-body text-brand-text hover:bg-pane sm:px-5"
        onClick={() => setDialog({ kind: 'addField' })}
      >
        <Plus className="size-4" />
        {t('noteTypes.addField')}
      </button>
    </SettingsGroup>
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
        onCheckedChange={(on) => run('noteType.update', { noteTypeId, colors: { [key]: on } })}
      />
    </Row>
  )
  const colours = (
    <SettingsGroup title={t('noteTypes.colors')} caption={t('noteTypes.colorsCaption')}>
      {colorRow('paper')}
      {colorRow('text')}
      {colorRow('drawings')}
    </SettingsGroup>
  )

  const review = (
    <SettingsGroup title={t('settings.review')}>
      <Row label={t('settings.autoplayAudio')} description={t('noteTypes.autoplayBody')}>
        <Segmented
          label={t('settings.autoplayAudio')}
          value={type.autoplay === false ? 'off' : 'setting'}
          options={[
            { value: 'setting', label: t('noteTypes.autoplay.setting') },
            { value: 'off', label: t('noteTypes.autoplay.off') },
          ]}
          onChange={(next) => run('noteType.update', { noteTypeId, autoplay: next === 'setting' })}
        />
      </Row>
    </SettingsGroup>
  )

  const danger = (
    <SettingsGroup title={t('settings.group.danger')} tone="danger">
      <Row
        label={t('noteTypes.delete')}
        description={
          type.notes > 0
            ? t('noteTypes.deleteInUse', { count: type.notes, shown: format.number(type.notes) })
            : t('noteTypes.deleteBody')
        }
      >
        <Button
          variant="dangerOutline"
          size="sm"
          disabled={type.notes > 0}
          onClick={() => setDialog({ kind: 'delete' })}
        >
          {t('noteTypes.deleteAction')}
        </Button>
      </Row>
    </SettingsGroup>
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

  const backToList = () => run('nav.settings.open', { section: 'noteTypes' })
  const header = (
    <div className="flex flex-col gap-2.5">
      {phone ? (
        <PhoneBar back={{ label: t('settings.noteTypes'), onBack: backToList }} />
      ) : (
        <BackLink tone="quiet" label={t('settings.noteTypes')} onBack={backToList} />
      )}
      <PageHeader
        title={type.name}
        titleDir="auto"
        lead={
          type.notes === 0
            ? t('noteTypes.noNotes')
            : t('settings.notesCount', { count: type.notes })
        }
        actions={
          <>
            <IconButton
              label={t('noteTypes.rename')}
              size="lg"
              tone="normal"
              onClick={() => setDialog({ kind: 'rename' })}
            >
              <Pencil />
            </IconButton>
            <Button variant="outline" onClick={() => setDialog({ kind: 'duplicate' })}>
              <Copy />
              {t('noteTypes.duplicate')}
            </Button>
          </>
        }
      />
    </div>
  )

  const columns = (
    <PanelRow align="start" gap={6}>
      {(!phone || pane === 'edit') && (
        <PanelColumn basis={520} gap={8}>
          {phone ? (
            <Section
              title={t('noteTypes.cards')}
              caption={t('noteTypes.cardsCaption')}
              heading={phone ? 'label' : 'title'}
            >
              {cardsBox}
            </Section>
          ) : (
            cardsBox
          )}
          {fields}
          {colours}
          {review}
          {danger}
        </PanelColumn>
      )}
      {!phone && <div className="sticky top-4 w-[440px] max-w-full shrink-0">{previewPanel}</div>}
      {phone && pane === 'preview' && <div className="w-full">{previewPanel}</div>}
    </PanelRow>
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
      {phone ? (
        columns
      ) : (
        <Section
          title={t('noteTypes.cards')}
          caption={t('noteTypes.cardsCaption')}
          heading={phone ? 'label' : 'title'}
        >
          {columns}
        </Section>
      )}
      <Dialogs
        dialog={dialog}
        type={type}
        onClose={() => setDialog(null)}
        onTemplate={setTemplateId}
      />
    </div>
  )
}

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
  const run = useRun()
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
          submitLabel={t('noteTypes.save')}
          initial={type.name}
          onClose={onClose}
          onSubmit={(name) => bus.execute('noteType.rename', { noteTypeId, name })}
        />
      )
    case 'duplicate':
      return (
        <NewNoteTypeDialog
          from={noteTypeId}
          onClose={onClose}
          onMade={(id) => run('nav.noteType.open', { noteTypeId: id })}
        />
      )
    case 'addCard':
      return (
        <NameDialog
          title={t('noteTypes.addCardTitle')}
          description={t('noteTypes.addCardBody')}
          label={t('noteTypes.cardName')}
          submitLabel={t('noteTypes.save')}
          initial=""
          onClose={onClose}
          onSubmit={async (name) => {
            const first = type.templates[0]!
            await bus.execute('noteType.template.add', {
              noteTypeId,
              name,
              front: first.front,
              back: first.back,
            })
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
          submitLabel={t('noteTypes.save')}
          initial={template.name}
          onClose={onClose}
          onSubmit={(name) =>
            bus.execute('noteType.update', {
              noteTypeId,
              templates: [{ template: template.name, name }],
            })
          }
        />
      )
    }
    case 'addField':
      return (
        <NameDialog
          title={t('noteTypes.addField')}
          label={t('noteTypes.fieldName')}
          submitLabel={t('noteTypes.save')}
          initial=""
          onClose={onClose}
          onSubmit={(name) => bus.execute('noteType.field.add', { noteTypeId, name })}
        />
      )
    case 'renameField':
      return (
        <NameDialog
          title={t('noteTypes.renameField')}
          description={t('noteTypes.renameFieldBody')}
          label={t('noteTypes.fieldName')}
          submitLabel={t('noteTypes.save')}
          initial={dialog.field}
          onClose={onClose}
          onSubmit={(name) =>
            bus.execute('noteType.field.rename', { noteTypeId, field: dialog.field, name })
          }
        />
      )
    case 'removeField':
      return (
        <Confirm
          title={t('noteTypes.removeFieldTitle', { name: dialog.field })}
          body={t('noteTypes.removeFieldBody')}
          action={t('noteTypes.removeField')}
          onOpenChange={(open) => !open && onClose()}
          destructive
          stay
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
          onOpenChange={(open) => !open && onClose()}
          destructive
          stay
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
          onOpenChange={(open) => !open && onClose()}
          destructive
          stay
          onConfirm={done(async () => {
            await bus.execute('noteType.delete', { noteTypeId }, { confirmed: true })
            await bus.execute('nav.settings.open', { section: 'noteTypes' })
          })}
        />
      )
  }
}
