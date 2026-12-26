import { UNREAD_HASH, type McpCallOptions, type McpOutcome } from '@keiko/commands'
import type { ImageFiles, ImageSource } from './images.ts'

export const WRITE_NOTES = 'note_batch_write'

const LISTED_PROBLEMS = 50

const IN_TEMPLATES =
  'Images to fetch, each by the name the templates show it with: <img src="map.png">. PNG, JPEG, GIF, WebP, AVIF or SVG, 10 MB each, at public https addresses. For images of your own, send them with notes of this type (note_upload_create).'

const IMAGES: Readonly<Record<string, string>> = {
  [WRITE_NOTES]:
    'Images to fetch, each by the name the notes\' fields or their note type\'s templates show it with: ![](map.png) or <img src="map.png">. PNG, JPEG, GIF, WebP, AVIF or SVG, 10 MB each, at public https addresses. For images of your own, note_upload_create.',
  noteType_create: IN_TEMPLATES,
  noteType_update: IN_TEMPLATES,
}

export const imagesParam = (tool: string): object | null =>
  IMAGES[tool]
    ? {
        type: 'array',
        description: IMAGES[tool],
        items: {
          type: 'object',
          properties: { name: { type: 'string' }, url: { type: 'string' } },
          required: ['name', 'url'],
          additionalProperties: false,
        },
      }
    : null

function refusal(message: string, issues: readonly string[] = []): McpOutcome {
  const more = issues.length - LISTED_PROBLEMS
  const listed = more > 0 ? [...issues.slice(0, LISTED_PROBLEMS), `and ${more} more`] : issues
  return {
    content: [`Refused (failed): ${message}`, ...listed].join('\n'),
    error: true,
    refusal: { code: 'failed', message, issues: listed },
  }
}

const refusedImages = (problems: readonly string[]) =>
  refusal(
    `Nothing was written: ${problems.length} image${problems.length === 1 ? '' : 's'} can't be used`,
    problems,
  )

export async function writeWithImages({
  run,
  input,
  source,
  files,
  userId,
  requestId,
}: {
  run(input: unknown, own: McpCallOptions): Promise<McpOutcome>
  input: Record<string, unknown>
  source: ImageSource
  files: ImageFiles | undefined
  userId: string
  requestId?: string
}): Promise<McpOutcome> {
  const request = requestId ? { requestId } : {}
  if (source.problems.length > 0) return refusedImages(source.problems)
  if (source.names.length === 0) return run(input, request)
  if (!files) return refusal('This server keeps no files, so nothing can bring images')
  const own = { ...request, sent: source.sent }
  const dryRun = input['dryRun'] === true
  const unread = source.names.map((name) => ({ name, hash: UNREAD_HASH, size: 0 }))
  const checked = await run(input, {
    ...own,
    files: unread,
    dryRun: dryRun ? true : 'unlessProposed',
  })
  if (checked.outcome?.status !== 'checked') return checked
  const { unusedImages = [] } = checked.outcome.result as { unusedImages?: string[] }
  const unused = new Set(unusedImages)
  const { images, problems } = await source.load(
    new Set(source.names.filter((name) => !unused.has(name))),
  )
  if (problems.length > 0) return refusedImages(problems)
  if (images.length > 0 && !dryRun) {
    if (!(await files.fits(userId, images)))
      return refusal('Nothing was written: this account has no room left for these images')
    await files.store(userId, images)
  }
  return run(input, {
    ...own,
    files: [
      ...images.map(({ name, hash, size }) => ({ name, hash, size })),
      ...unread.filter(({ name }) => unused.has(name)),
    ],
  })
}
