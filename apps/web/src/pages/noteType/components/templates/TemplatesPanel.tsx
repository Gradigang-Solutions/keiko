import { useT } from '@/shared/hooks/i18n/useT'
import { Panel } from '@/shared/ui/panel/Panel'
import { useNoteTypeDraft } from '../NoteTypeDraft'
import { TemplateCode } from './TemplateCode'
import { SaveBar } from './SaveBar'
import { TemplateTabs } from './TemplateTabs'
import { TemplateToolbar } from './TemplateToolbar'

export function TemplatesPanel() {
  const t = useT()
  const { type, active, side, value, edit, code } = useNoteTypeDraft()
  const insert = [
    ...type.fields.map((field) => field.name),
    ...(side === 'back' ? ['FrontSide'] : []),
    'Tags',
  ]
  return (
    <Panel clip="hidden">
      <TemplateTabs />
      <TemplateToolbar />
      <div className="border-t border-line-soft">
        <TemplateCode
          ref={code}
          value={value}
          language={side === 'styling' ? 'css' : 'html'}
          label={`${active.name} · ${t(`noteTypes.${side}`)}`}
          onChange={edit}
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
      <SaveBar />
    </Panel>
  )
}
