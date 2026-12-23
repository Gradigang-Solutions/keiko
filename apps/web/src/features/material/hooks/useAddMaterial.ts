import { toast } from '@keiko/ui-web/components/sonner'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { holdWork } from '@/shared/lib/screen/openWork'
import { kindOf, titleOf } from '../lib/materialFiles'

/** Stored on this device first, so the file syncs before the material does. */
export function useAddMaterial() {
  const t = useT()
  const { bus, files: deviceFiles } = useDevice()
  const store = async (topicId: string, files: readonly File[]) => {
    for (const file of files) {
      const kind = kindOf(file)
      if (!kind) {
        toast.error(t('material.unsupported', { name: file.name }))
        continue
      }
      try {
        if (kind === 'note') {
          await bus.execute('topic.material.add', {
            topicId,
            kind,
            title: titleOf(file),
            markdown: await file.text(),
          })
        } else {
          const blobId = await deviceFiles.put(file)
          await bus.execute('topic.material.add', {
            topicId,
            kind,
            title: titleOf(file),
            blobId,
          })
        }
      } catch (error) {
        reportFailure(t, error)
      }
    }
  }
  return {
    async addFiles(topicId: string, files: readonly File[]) {
      const release = holdWork()
      try {
        await store(topicId, files)
      } finally {
        release()
      }
    },
    async addLink(topicId: string, url: string) {
      try {
        await bus.execute('topic.material.add', { topicId, kind: 'link', url: url.trim() })
        return true
      } catch (error) {
        reportFailure(t, error)
        return false
      }
    },
  }
}
