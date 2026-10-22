import type { ReactNode } from 'react'
import { useState } from 'react'
import { Input } from '@keiko/ui-web/components/input'
import { reportFailure } from '@/lib/errors'
import { useT } from '@/lib/language'
import { FormDialog } from './FormDialog'

/** Closes once `onSubmit` resolves; a failure shows a toast and keeps it open. */
export function NameDialog({
  open = true,
  title,
  description,
  label,
  initial,
  submitLabel,
  onSubmit,
  onClose,
}: {
  open?: boolean
  title: ReactNode
  description?: ReactNode
  label?: string
  initial: string
  submitLabel: string
  onSubmit: (name: string) => Promise<unknown>
  onClose: () => void
}) {
  const t = useT()
  const [name, setName] = useState(initial)
  const [busy, setBusy] = useState(false)
  const trimmed = name.trim()
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      onOpen={() => setName(initial)}
      title={title}
      description={description}
      width="sm"
      gap="4"
      submitLabel={submitLabel}
      submitDisabled={busy || !trimmed || trimmed === initial}
      onSubmit={() => {
        setBusy(true)
        onSubmit(trimmed)
          .then(onClose)
          .catch((error: unknown) => reportFailure(t, error))
          .finally(() => setBusy(false))
      }}
    >
      <Input
        dir="auto"
        autoFocus
        aria-label={label}
        placeholder={label}
        value={name}
        maxLength={100}
        onChange={(event) => setName(event.target.value)}
      />
    </FormDialog>
  )
}
