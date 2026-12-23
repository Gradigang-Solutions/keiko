import type { UiService } from '@keiko/commands'
import type { PageFiles } from '@/shared/lib/device'
import { documentService } from '@/features/material'
import { authService } from '@/shared/lib/account/auth/signOut'
import { sendError } from '@/worker/errors'
import type { PageCall, ToWorker } from '@/worker/messages'

export function pageServices(ui: UiService, files: PageFiles, send: (message: ToWorker) => void) {
  const documents = documentService((hash) => files.get(hash))
  const services: Record<string, Record<string, (...args: never[]) => unknown>> = {
    ui: ui as never,
    auth: authService as never,
    documents: { pages: (blobId: string) => documents.pages(blobId) },
  }
  return (message: PageCall) => {
    const [service, method] = message.path as [string, string]
    Promise.resolve()
      .then(() => services[service]![method]!(...(message.args as never[])))
      .then(
        (value) => !message.oneWay && send({ type: 'pageAnswer', id: message.id, value }),
        (error: unknown) =>
          !message.oneWay && send({ type: 'pageAnswer', id: message.id, error: sendError(error) }),
      )
  }
}
