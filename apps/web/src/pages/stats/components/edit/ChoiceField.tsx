import { SelectItem } from '@keiko/ui-web/components/select'
import { FormField } from '@/shared/ui/forms/FormField'
import { NullableSelect } from '@/shared/ui/forms/NullableSelect'

export function ChoiceField<V extends string>({
  label,
  none,
  value,
  options,
  onChange,
}: {
  label: string
  none?: string
  value: V | undefined
  options: readonly { value: V; label: string }[]
  onChange: (value: V | null) => void
}) {
  return (
    <FormField label={label}>
      <NullableSelect
        label={label}
        value={value ?? null}
        onChange={(next) => onChange(next as V | null)}
        {...(none ? { none } : {})}
      >
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            <span dir="auto">{option.label}</span>
          </SelectItem>
        ))}
      </NullableSelect>
    </FormField>
  )
}
