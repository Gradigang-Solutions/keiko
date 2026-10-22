import type { CommandId, CommandMap } from '@keiko/commands'
import type { ReactNode } from 'react'
import { useRun } from '@/lib/device/errors'
import { ChevronForward } from './ChevronForward'

/** A command id with its params, as `run` takes them. */
export type CommandCall = {
  [K in CommandId]: undefined extends CommandMap[K]['params']
    ? readonly [K] | readonly [K, CommandMap[K]['params']]
    : readonly [K, CommandMap[K]['params']]
}[CommandId]

const values = {
  count: 'font-mono text-ui text-ink-4',
  plain: 'text-body text-ink-3',
  link: 'text-body text-brand-text',
}

/** A phone row that opens another screen. */
export function LinkRow({
  icon,
  label,
  value,
  valueTone = 'plain',
  ...open
}: {
  icon?: ReactNode
  label: string
  value?: ReactNode
  valueTone?: keyof typeof values
} & ({ command: CommandCall } | { onClick: () => void })) {
  const run = useRun()
  const go = () => {
    if ('onClick' in open) return open.onClick()
    const [id, params] = open.command
    run(id, params)
  }
  return (
    <button
      type="button"
      className="flex w-full items-center gap-3 border-b border-line-soft px-4 py-3 text-start text-lead last:border-b-0 [&>svg:first-child]:size-5 [&>svg:first-child]:text-ink-3"
      onClick={go}
    >
      {icon}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {value !== undefined && <span className={values[valueTone]}>{value}</span>}
      <ChevronForward />
    </button>
  )
}
