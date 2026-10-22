import { Confirm } from '@/shared/ui/dialogs/Confirm'
import { Notice } from '@/shared/ui/feedback/Notice'
import { Button } from '@keiko/ui-web/components/button'
import { Checkbox } from '@keiko/ui-web/components/checkbox'
import { cn } from '@keiko/ui-web/lib/utils'
import { useState } from 'react'
import { useT } from '@/shared/hooks/i18n/useT'

export function UnusedNotice({
  items,
  mono = false,
  text,
  title,
  body,
  removeLabel,
  onRemove,
}: {
  items: readonly { id: string; label: string }[]
  mono?: boolean
  text: (count: number) => string
  title: string
  body: string
  removeLabel: (count: number) => string
  onRemove: (ids: string[]) => void
}) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const [kept, setKept] = useState<ReadonlySet<string>>(new Set())
  if (items.length === 0) return null
  const chosen = items.filter((item) => !kept.has(item.id))
  const toggle = (id: string) =>
    setKept((was) => {
      const next = new Set(was)
      if (!next.delete(id)) next.add(id)
      return next
    })
  return (
    <>
      <Notice
        action={
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setKept(new Set())
              setOpen(true)
            }}
          >
            {t('unused.open')}
          </Button>
        }
      >
        {text(items.length)}
      </Notice>
      <Confirm
        open={open}
        onOpenChange={setOpen}
        title={title}
        body={body}
        action={removeLabel(chosen.length)}
        destructive
        disabled={chosen.length === 0}
        onConfirm={() => onRemove(chosen.map((item) => item.id))}
      >
        <ul className="flex max-h-64 flex-col gap-1.5 overflow-y-auto">
          {items.map((item) => (
            <li key={item.id}>
              <label className="flex items-center gap-2.5 text-ui">
                <Checkbox checked={!kept.has(item.id)} onCheckedChange={() => toggle(item.id)} />
                <span dir="auto" className={cn('min-w-0 truncate', mono && 'font-mono')}>
                  {item.label}
                </span>
              </label>
            </li>
          ))}
        </ul>
      </Confirm>
    </>
  )
}
