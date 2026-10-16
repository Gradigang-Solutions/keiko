import { cn } from 'cn'
import { Upload } from 'lucide-react'
import { useRef, useState } from 'react'

/** A drop zone for files (and a button to browse for them). */
export function DropZone({
  onFiles,
  title,
  detail,
  className,
  accept,
  multiple = true,
}: {
  onFiles: (files: File[]) => void
  title: string
  detail: string
  className?: string
  /** The files the picker offers (material by default). */
  accept: string
  multiple?: boolean
}) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  return (
    <button
      type="button"
      className={cn(
        'flex w-full items-center gap-3 rounded-xl border border-dashed border-line px-4 py-4 text-start hover:bg-pane',
        over && 'border-brand bg-brand/5',
        className,
      )}
      onClick={() => input.current?.click()}
      onDragOver={(event) => {
        event.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault()
        setOver(false)
        onFiles([...event.dataTransfer.files])
      }}
    >
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-pane text-ink-3">
        <Upload className="size-4" />
      </span>
      <span className="flex flex-col gap-0.5">
        <span className="text-[13.5px] text-ink-1">{title}</span>
        <span className="text-[12px] text-ink-4">{detail}</span>
      </span>
      <input
        ref={input}
        type="file"
        multiple={multiple}
        accept={accept}
        className="hidden"
        onChange={(event) => {
          onFiles([...(event.target.files ?? [])])
          event.target.value = ''
        }}
      />
    </button>
  )
}
