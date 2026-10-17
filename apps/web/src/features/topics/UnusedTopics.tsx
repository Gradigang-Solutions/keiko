import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@keiko/ui-web/components/alert-dialog'
import { Button } from '@keiko/ui-web/components/button'
import { Checkbox } from '@keiko/ui-web/components/checkbox'
import { useState } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useT } from '@/lib/language'
import { useQuery } from '@/lib/read'

/**
 * The topics nothing holds any more (03 §3), left by a deck deleted before its topics went with it
 * or made and never filled: a notice while there are some, opening a list to remove them from,
 * each ticked until unticked.
 */
export function UnusedTopics() {
  const t = useT()
  const { bus } = useDevice()
  const unused = useQuery('topic.unused.list', undefined)
  const [open, setOpen] = useState(false)
  const [kept, setKept] = useState<ReadonlySet<string>>(new Set())
  if (!unused || unused.length === 0) return null
  const chosen = unused.filter((topic) => !kept.has(topic.id))
  const toggle = (id: string) =>
    setKept((was) => {
      const next = new Set(was)
      if (!next.delete(id)) next.add(id)
      return next
    })
  return (
    <>
      <div className="flex items-center gap-3 rounded-lg border border-line bg-pane px-3 py-2 text-[13px] text-ink-2">
        <span className="min-w-0 flex-1">{t('topics.unused', { count: unused.length })}</span>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setKept(new Set())
            setOpen(true)
          }}
        >
          {t('topics.unusedOpen')}
        </Button>
      </div>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('topics.unusedTitle')}</AlertDialogTitle>
            <AlertDialogDescription>{t('topics.unusedBody')}</AlertDialogDescription>
          </AlertDialogHeader>
          <ul className="flex max-h-64 flex-col gap-1.5 overflow-y-auto">
            {unused.map((topic) => (
              <li key={topic.id}>
                <label className="flex items-center gap-2.5 text-[13px]">
                  <Checkbox
                    checked={!kept.has(topic.id)}
                    onCheckedChange={() => toggle(topic.id)}
                  />
                  <span dir="auto" className="min-w-0 truncate font-mono">
                    {topic.path}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('dialog.cancel')}</AlertDialogCancel>
            <Button
              className="bg-red text-white hover:bg-red/90"
              disabled={chosen.length === 0}
              onClick={() => {
                setOpen(false)
                void bus
                  .execute(
                    'topic.unused.delete',
                    { topicIds: chosen.map((topic) => topic.id) },
                    { confirmed: true },
                  )
                  .catch((error: unknown) => reportFailure(t, error))
              }}
            >
              {t('topics.unusedRemove', { count: chosen.length })}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
