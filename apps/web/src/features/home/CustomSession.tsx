import type { CommandMap } from '@keiko/commands'
import { flagColors, type CustomPreset, type FlagColor } from '@keiko/core'
import { Button } from '@keiko/ui-web/components/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import { Input } from '@keiko/ui-web/components/input'
import { Label } from '@keiko/ui-web/components/label'
import { RadioGroup, RadioGroupItem } from '@keiko/ui-web/components/radio-group'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@keiko/ui-web/components/select'
import { Switch } from '@keiko/ui-web/components/switch'
import { useState } from 'react'
import { useT } from '@/lib/language'
import { useQuery } from '@/lib/read'
import { flagDots } from '@/features/review/Review'
import { useStartReview } from '@/features/review/start'

type ScopeKind = 'all' | 'deck' | 'topic' | 'search'
type PresetKind = CustomPreset['kind']

interface DeckNode {
  id: string
  path: string
  children: DeckNode[]
}

const flatten = (decks: readonly DeckNode[]): DeckNode[] =>
  decks.flatMap((deck) => [deck, ...flatten(deck.children)])

/**
 * Custom session (01 §4.2, Anki's Custom Study): a scope, a preset, and whether answers count
 * toward the schedule (off: a preview).
 */
export function CustomSessionDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const t = useT()
  const startReview = useStartReview()
  const decks = useQuery('deck.list', undefined)
  const topics = useQuery('topic.list', { sort: 'name' })
  const [scopeKind, setScopeKind] = useState<ScopeKind>('all')
  const [deckId, setDeckId] = useState('')
  const [topicId, setTopicId] = useState('')
  const [query, setQuery] = useState('')
  const [preset, setPreset] = useState<PresetKind>('due')
  const [days, setDays] = useState(1)
  const [flag, setFlag] = useState<FlagColor>('red')
  const [reschedule, setReschedule] = useState(true)

  const scope: CommandMap['review.start']['params']['scope'] | null =
    scopeKind === 'all'
      ? { kind: 'all' }
      : scopeKind === 'deck'
        ? deckId
          ? { kind: 'deck', deckId }
          : null
        : scopeKind === 'topic'
          ? topicId
            ? { kind: 'topic', topicId }
            : null
          : query.trim()
            ? { kind: 'search', query: query.trim() }
            : null
  const span = Math.min(365, Math.max(1, Math.round(days) || 1))
  const chosen: CustomPreset =
    preset === 'due'
      ? { kind: 'due' }
      : preset === 'flag'
        ? { kind: 'flag', flag }
        : { kind: preset, days: span }

  const start = async () => {
    if (!scope) return
    if (await startReview({ scope, custom: { preset: chosen, reschedule } })) onOpenChange(false)
  }
  const presets: { kind: PresetKind; hint: string }[] = [
    { kind: 'due', hint: t('custom.preset.dueHint') },
    { kind: 'forgotten', hint: t('custom.preset.forgottenHint', { days: span }) },
    { kind: 'ahead', hint: t('custom.preset.aheadHint', { days: span }) },
    { kind: 'previewNew', hint: t('custom.preset.previewNewHint', { days: span }) },
    { kind: 'flag', hint: t('custom.preset.flagHint') },
  ]

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle>{t('custom.title')}</DialogTitle>
          <DialogDescription>{t('custom.body')}</DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-5"
          onSubmit={(event) => {
            event.preventDefault()
            void start()
          }}
        >
          <div className="flex flex-col gap-2">
            <Label>{t('custom.scope')}</Label>
            <div className="flex flex-wrap gap-2">
              <Select value={scopeKind} onValueChange={(value) => setScopeKind(value as ScopeKind)}>
                <SelectTrigger className="w-40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(['all', 'deck', 'topic', 'search'] as const).map((kind) => (
                    <SelectItem key={kind} value={kind}>
                      {t(`custom.scope.${kind}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {scopeKind === 'deck' && (
                <Select value={deckId} onValueChange={setDeckId}>
                  <SelectTrigger className="min-w-0 flex-1">
                    <SelectValue placeholder={t('custom.chooseDeck')} />
                  </SelectTrigger>
                  <SelectContent>
                    {flatten(decks ?? []).map((deck) => (
                      <SelectItem key={deck.id} value={deck.id}>
                        <span dir="auto">{deck.path}</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              {scopeKind === 'topic' && (
                <Select value={topicId} onValueChange={setTopicId}>
                  <SelectTrigger className="min-w-0 flex-1">
                    <SelectValue placeholder={t('custom.chooseTopic')} />
                  </SelectTrigger>
                  <SelectContent>
                    {(topics ?? []).map((topic) => (
                      <SelectItem key={topic.id} value={topic.id}>
                        <span dir="auto" className="font-mono">
                          {topic.path}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              {scopeKind === 'search' && (
                <Input
                  dir="auto"
                  className="min-w-0 flex-1 font-mono"
                  value={query}
                  placeholder={t('custom.searchPlaceholder')}
                  onChange={(event) => setQuery(event.target.value)}
                />
              )}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <Label>{t('custom.preset')}</Label>
            <RadioGroup value={preset} onValueChange={(value) => setPreset(value as PresetKind)}>
              {presets.map(({ kind, hint }) => (
                <label key={kind} className="flex cursor-pointer items-start gap-2.5">
                  <RadioGroupItem value={kind} className="mt-0.5" />
                  <span className="flex flex-col">
                    <span className="text-[13.5px] font-medium">{t(`custom.preset.${kind}`)}</span>
                    <span className="text-[12.5px] text-ink-4">{hint}</span>
                  </span>
                </label>
              ))}
            </RadioGroup>
            {(preset === 'forgotten' || preset === 'ahead' || preset === 'previewNew') && (
              <div className="flex items-center gap-2 ps-6">
                <Label htmlFor="custom-days">{t('custom.days')}</Label>
                <Input
                  id="custom-days"
                  type="number"
                  min={1}
                  max={365}
                  className="w-20"
                  value={days}
                  onChange={(event) => setDays(Number(event.target.value))}
                />
              </div>
            )}
            {preset === 'flag' && (
              <div className="flex items-center gap-2 ps-6">
                <Label>{t('custom.flag')}</Label>
                <Select value={flag} onValueChange={(value) => setFlag(value as FlagColor)}>
                  <SelectTrigger className="w-40">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {flagColors.map((color) => (
                      <SelectItem key={color} value={color}>
                        <span
                          className="size-2.5 rounded-full"
                          style={{ background: flagDots[color] }}
                        />
                        {t(`flag.${color}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          <label className="flex cursor-pointer items-start gap-3">
            <Switch checked={reschedule} onCheckedChange={setReschedule} className="mt-0.5" />
            <span className="flex flex-col">
              <span className="text-[13.5px] font-medium">{t('custom.reschedule')}</span>
              <span className="text-[12.5px] text-ink-4">{t('custom.rescheduleHint')}</span>
            </span>
          </label>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t('custom.cancel')}
            </Button>
            <Button type="submit" disabled={!scope}>
              {t('custom.start')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
