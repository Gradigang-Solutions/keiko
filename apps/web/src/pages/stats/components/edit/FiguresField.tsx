import { statsFigures, type StatsFigure } from '@keiko/commands'
import { Checkbox } from '@keiko/ui-web/components/checkbox'
import { useT } from '@/shared/hooks/i18n/useT'
import { FormField } from '@/shared/ui/forms/FormField'

export function FiguresField({
  value,
  onChange,
}: {
  value: readonly StatsFigure[]
  onChange: (value: StatsFigure[]) => void
}) {
  const t = useT()
  const chosen = new Set(value)
  return (
    <FormField label={t('stats.field.figures')} gap="2">
      <div className="grid grid-cols-2 gap-2">
        {statsFigures.map((figure) => (
          <label key={figure} className="flex items-center gap-2 text-body text-ink-2">
            <Checkbox
              checked={chosen.has(figure)}
              onCheckedChange={(on) =>
                onChange(
                  on === true ? [...value, figure] : value.filter((other) => other !== figure),
                )
              }
            />
            {t(`stats.${figure}`)}
          </label>
        ))}
      </div>
    </FormField>
  )
}
