import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@keiko/ui-web/components/select'
import { toast } from '@keiko/ui-web/components/sonner'
import { Switch } from '@keiko/ui-web/components/switch'
import { cn } from '@keiko/ui-web/lib/utils'
import { useState, type ReactNode } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { saveFile } from '@/lib/files'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { useQuery } from '@/lib/read'
import { useDeckOptions } from '@/components/DeckSelect'
import { Row, Segmented } from '@/components/SettingRow'
import { Panel } from '@/components/panel/Panel'

function scopeOf(value: string) {
  const [kind, id] = value.split(':') as [string, string]
  return kind === 'deck'
    ? ({ kind: 'deck', deckId: id } as const)
    : kind === 'topic'
      ? ({ kind: 'topic', topicId: id } as const)
      : ({ kind: 'all' } as const)
}

export function ExportForm({
  id,
  footer,
  onDone,
  framed = false,
}: {
  id: string
  footer: (busy: boolean) => ReactNode
  onDone?: () => void
  framed?: boolean
}) {
  const t = useT()
  const format = useFormat()
  const { bus, exports } = useDevice()
  const decks = useDeckOptions()
  const topics = useQuery('topic.list', { sort: 'name' })
  const [what, setWhat] = useState('all')
  const [kind, setKind] = useState<'keiko' | 'apkg' | 'csv'>('keiko')
  const [history, setHistory] = useState(true)
  const [media, setMedia] = useState(true)
  const [busy, setBusy] = useState(false)
  const run = async () => {
    setBusy(true)
    try {
      if (kind === 'keiko') {
        const file = await bus.execute('library.export', { media })
        await saveFile(exports, file)
        toast.success(t('settings.libraryExported', { name: file.name }))
      } else {
        const file = await bus.execute('export.run', {
          scope: scopeOf(what),
          format: kind,
          history,
        })
        await saveFile(exports, file)
        toast.success(t('settings.exported', { name: file.name, notes: format.number(file.notes) }))
      }
      onDone?.()
    } catch (error) {
      reportFailure(t, error)
    } finally {
      setBusy(false)
    }
  }
  const rows = (
    <>
      <Row
        label={t('settings.exportFormat')}
        description={t(kind === 'keiko' ? 'settings.libraryFileBody' : 'settings.exportFormatBody')}
      >
        <Segmented
          label={t('settings.exportFormat')}
          value={kind}
          options={[
            { value: 'keiko', label: '.keiko' },
            { value: 'apkg', label: '.apkg' },
            { value: 'csv', label: 'CSV' },
          ]}
          onChange={setKind}
        />
      </Row>
      {kind !== 'keiko' && (
        <Row label={t('settings.exportWhat')}>
          <Select value={what} onValueChange={setWhat}>
            <SelectTrigger className="w-56" aria-label={t('settings.exportWhat')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('settings.exportEverything')}</SelectItem>
              {decks && decks.length > 0 && (
                <SelectGroup>
                  <SelectLabel>{t('settings.exportDecks')}</SelectLabel>
                  {decks.map((deck) => (
                    <SelectItem key={deck.id} value={`deck:${deck.id}`}>
                      <span dir="auto">{deck.path}</span>
                    </SelectItem>
                  ))}
                </SelectGroup>
              )}
              {topics && topics.length > 0 && (
                <SelectGroup>
                  <SelectLabel>{t('settings.exportTopics')}</SelectLabel>
                  {topics.map((topic) => (
                    <SelectItem key={topic.id} value={`topic:${topic.id}`}>
                      <span dir="auto" className="font-mono text-ui">
                        {topic.path}
                      </span>
                    </SelectItem>
                  ))}
                </SelectGroup>
              )}
            </SelectContent>
          </Select>
        </Row>
      )}
      {kind === 'keiko' && (
        <Row
          label={t('settings.libraryMedia')}
          description={t('settings.libraryMediaBody')}
          htmlFor={`${id}-media`}
        >
          <Switch id={`${id}-media`} checked={media} onCheckedChange={setMedia} />
        </Row>
      )}
      {kind === 'apkg' && (
        <Row
          label={t('settings.exportHistory')}
          description={t('settings.exportHistoryBody')}
          htmlFor={`${id}-history`}
        >
          <Switch id={`${id}-history`} checked={history} onCheckedChange={setHistory} />
        </Row>
      )}
    </>
  )
  return (
    <form
      id={id}
      onSubmit={(event) => {
        event.preventDefault()
        if (!busy) void run()
      }}
      className={cn(framed && 'flex flex-col gap-4.5')}
    >
      {framed ? <Panel clip="hidden">{rows}</Panel> : rows}
      {footer(busy)}
    </form>
  )
}
