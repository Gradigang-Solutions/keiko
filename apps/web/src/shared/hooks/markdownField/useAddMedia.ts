import type { EditorView } from '@codemirror/view'
import { FILE_MAX_SIZE, mediaNameOf, type FieldFormat } from '@keiko/core'
import { toast } from '@keiko/ui-web/components/sonner'
import { useEffect, useRef } from 'react'
import { holdWork } from '@/shared/lib/screen/openWork'
import { useDevice } from '../device/useDevice'
import { useFormat } from '../i18n/useFormat'
import { useT } from '../i18n/useT'

export const mediaIn = (files: FileList | undefined | null) =>
  [...(files ?? [])].filter((file) => /^(image|audio|video)\//.test(file.type))

function referenceTo(name: string, type: string, format: FieldFormat): string {
  if (type.startsWith('audio/')) return `[sound:${name}]`
  if (type.startsWith('video/')) return `<video src="${name}" controls></video>`
  return format === 'html' ? `<img src="${name}">` : `![](${name})`
}

/**
 * Adds pasted or dropped files to the library and their references at `at`. Refuses files
 * larger than the server takes: they would never sync. A ref, so the editor made once calls
 * the latest.
 */
export function useAddMedia(format: FieldFormat) {
  const t = useT()
  const formatting = useFormat()
  const { bus, files } = useDevice()
  const add = useRef<(editor: EditorView, list: File[], at: number) => Promise<void>>(
    async () => {},
  )
  const insert = async (editor: EditorView, list: File[], at: number) => {
    const references: string[] = []
    for (const file of list) {
      if (file.size > FILE_MAX_SIZE) {
        toast.error(
          t('editor.media.tooLarge', { name: file.name, size: formatting.bytes(FILE_MAX_SIZE) }),
        )
        continue
      }
      const blobId = await files.put(file)
      const { name } = await bus.execute('media.add', {
        name: mediaNameOf(file.name, file.type),
        blobId,
        size: file.size,
      })
      references.push(referenceTo(name, file.type, format))
    }
    if (references.length === 0) return
    const text = references.join('\n')
    const position = Math.min(at, editor.state.doc.length)
    editor.dispatch({
      changes: { from: position, insert: text },
      selection: { anchor: position + text.length },
    })
    editor.focus()
  }
  useEffect(() => {
    add.current = async (...given) => {
      const release = holdWork()
      try {
        await insert(...given)
      } finally {
        release()
      }
    }
  })
  return add
}
