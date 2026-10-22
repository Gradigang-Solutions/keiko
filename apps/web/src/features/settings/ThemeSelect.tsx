import { themes, type ThemeId } from '@keiko/tokens'
import { cn } from '@keiko/ui-web/lib/utils'
import { useT } from '@/lib/language'
import { SearchSelect } from '@/components/forms/select/SearchSelect'

function Swatch({ id, className }: { id: ThemeId; className?: string }) {
  const { colors } = themes[id]
  return (
    <span
      aria-hidden
      className={cn('flex shrink-0 items-center gap-1 rounded-md border px-1.5', className)}
      style={{ background: colors.paper, borderColor: colors.line }}
    >
      {[colors.accent, colors.ink3, colors.green, colors.red].map((color, i) => (
        <span key={i} className="size-2 rounded-full" style={{ background: color }} />
      ))}
    </span>
  )
}

export function ThemeSelect({
  id,
  value,
  groups,
  onChange,
  onPreview,
}: {
  id?: string
  value: ThemeId | undefined
  groups: readonly { label: string; ids: readonly ThemeId[] }[]
  onChange: (id: ThemeId) => void
  onPreview: (id: ThemeId | null) => void
}) {
  const t = useT()
  const theme = value && themes[value]
  return (
    <SearchSelect
      {...(id ? { id } : {})}
      value={value}
      disabled={!theme}
      triggerStyle={
        theme
          ? {
              background: theme.colors.paper,
              borderColor: theme.colors.line,
              color: theme.colors.ink1,
            }
          : undefined
      }
      trigger={
        <>
          <span className="min-w-0 flex-1 truncate">{theme?.name}</span>
          {value && <Swatch id={value} className="h-5 border-0 px-0" />}
        </>
      }
      groups={groups.map((group) => ({
        label: group.label,
        items: group.ids.map((themeId) => ({
          value: themeId,
          keywords: [themes[themeId].name],
          content: (
            <>
              <Swatch id={themeId} className="h-5" />
              <span className="min-w-0 flex-1 truncate">{themes[themeId].name}</span>
            </>
          ),
        })),
      }))}
      placeholder={t('settings.theme.search')}
      empty={t('settings.theme.none')}
      onSelect={(next) => onChange(next as ThemeId)}
      onHighlight={(next) => {
        if (next === null) onPreview(null)
        else if (next in themes) onPreview(next as ThemeId)
      }}
    />
  )
}
