import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@keiko/ui-web/components/select'
import { useNoteTypeName } from '@/lib/noteTypes'
import { useQuery } from '@/lib/read'

export function NoteTypeSelect({
  id,
  value,
  onChange,
}: {
  id: string
  value: string
  onChange: (noteTypeId: string) => void
}) {
  const noteTypes = useQuery('noteType.list', undefined)
  const typeName = useNoteTypeName()
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger id={id} className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {(noteTypes ?? []).map((type) => (
          <SelectItem key={type.id} value={type.id}>
            {typeName(type)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
