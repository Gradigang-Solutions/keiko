import { SelectItem } from '@keiko/ui-web/components/select'
import { ArrowLeft } from 'lucide-react'
import { NullableSelect } from '@/components/forms/select/NullableSelect'

/** A row per name of the new type, each choosing what of the old type fills it. */
export function MapRows({
  names,
  choices,
  map,
  onChange,
  none,
}: {
  names: readonly string[]
  choices: readonly string[]
  map: Record<string, string | null>
  onChange: (map: Record<string, string | null>) => void
  none: string
}) {
  return names.map((name) => (
    <div key={name} className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
      <span dir="auto" className="truncate text-ui font-medium">
        {name}
      </span>
      <ArrowLeft className="size-3.5 text-ink-4 rtl:-scale-x-100" />
      <NullableSelect
        value={map[name] ?? null}
        onChange={(value) => onChange({ ...map, [name]: value })}
        none={none}
      >
        {choices.map((choice) => (
          <SelectItem key={choice} value={choice}>
            <span dir="auto">{choice}</span>
          </SelectItem>
        ))}
      </NullableSelect>
    </div>
  ))
}
