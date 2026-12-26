import { randomUUID } from 'node:crypto'
import { mkdtemp, open, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileSource } from '@keiko/anki/node'
import type { McpOutcome } from '@keiko/commands'
import type { ImageNet } from './addresses.ts'
import { addressedImages, MAX_BATCH_BYTES, NO_IMAGES, type ImageSource } from './images.ts'
import { MAX_NOTES_BYTES, openNotesZip, UploadError } from './unzip.ts'

const LINK_MS = 15 * 60_000
const PURPOSE = 'noteUpload'

export interface Uploads<Caller> {
  url: string
  issue(payload: Record<string, unknown>, ttlMs: number): string
  check(token: string): Record<string, unknown> | null
  callerOf(userId: string, clientId: string): Promise<Caller | null>
}

interface Link {
  id: string
  userId: string
  clientId: string
  proposalId?: string
  dryRun?: boolean
}

export const uploadTool = {
  name: 'note_upload_create',
  description:
    'A link a script sends notes and their images to, for when you can run code: it takes what note_batch_write takes, as JSON or in a zip with the image files. Good for 15 minutes, for any number of tries. What it receives is proposed to the user, as with note_batch_write.',
  inputSchema: {
    type: 'object',
    properties: {
      proposalId: {
        type: 'string',
        description:
          'A pending proposal you made earlier in this work (its id from that reply), which the notes join. Leave it out to start a new proposal.',
      },
      dryRun: {
        type: 'boolean',
        description: 'True for a link that checks what it receives without proposing it.',
      },
    },
    additionalProperties: false,
  },
}

export function createLink(
  uploads: Uploads<unknown>,
  { userId, clientId }: { userId: string; clientId: string },
  input: Record<string, unknown>,
): string {
  const { proposalId, dryRun } = input
  const link: Link = {
    id: randomUUID(),
    userId,
    clientId,
    ...(typeof proposalId === 'string' ? { proposalId } : {}),
    ...(dryRun === true ? { dryRun } : {}),
  }
  const url = `${uploads.url}/${uploads.issue({ ...link, purpose: PURPOSE }, LINK_MS)}`
  return `Send notes to this link within 15 minutes, with no sign-in:
curl -sS --data-binary @notes.zip -o reply.json '${url}'; head -c 800 reply.json

- notes.json holds what note_batch_write takes: { "deck": "Europe::France", "noteTypeId", "tags", "notes": [{ "fields": {…}, "deck" }] }. Decks not there yet are made. Send it alone, or
- a zip of notes.json and the images its fields (![](map.png), or <img src="map.png"> in HTML) or its note type's templates name, 200 MB at most.
Images are PNG, JPEG, GIF, WebP, AVIF or SVG (without script), 10 MB each, with no space, bracket, quote or slash in their names. About 1000 pixels wide is sharp on a card, however tall. "images": [{ "name", "url" }] adds some from the web. A note with a "noteId" corrects that note, pending ones too: give only the fields that change, and no image again unless you replace it: name the new one in its field, under the same name or another. Keiko adds a few characters to each image's name, so no two share one: later calls to the same proposal can use the name you sent.
The reply is JSON: what was proposed, then noteIds in the order sent (keep them for corrections), or every problem. After a refusal, fix the notes and send them to the same link; sending the same ones again proposes nothing twice. Another batch needs another link. Whoever has the link can propose notes for this user: don't publish it.`
}

export const BUSY = 'Another batch with images is running: send this one once it has answered'

const IDLE_MS = 60_000

const json = (status: number, body: object) => Response.json(body, { status })

class TooLarge extends Error {}

function arriving<T>(part: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new UploadError('Nothing arrived for a minute: send it again')),
      IDLE_MS,
    )
    part.then(resolve, reject).finally(() => clearTimeout(timer))
  })
}

async function spool(request: Request, path: string): Promise<number> {
  const file = await open(path, 'w')
  let size = 0
  try {
    if (Number(request.headers.get('content-length')) > MAX_BATCH_BYTES) throw new TooLarge()
    const reader = request.body?.getReader()
    if (!reader) return 0
    try {
      for (;;) {
        const { done, value } = await arriving(reader.read())
        if (done) return size
        size += value.length
        if (size > MAX_BATCH_BYTES) throw new TooLarge()
        await file.writeFile(value)
      }
    } catch (error) {
      reader.cancel().catch(() => undefined)
      throw error
    }
  } finally {
    await file.close()
  }
}

function batchIn(bytes: Uint8Array): Record<string, unknown> {
  let batch: unknown
  try {
    batch = JSON.parse(new TextDecoder().decode(bytes))
  } catch (error) {
    throw new UploadError(`The notes aren't valid JSON: ${(error as Error).message}`)
  }
  if (!batch || typeof batch !== 'object' || Array.isArray(batch))
    throw new UploadError('The notes are a JSON object, as note_batch_write takes')
  return batch as Record<string, unknown>
}

function both(files: ImageSource, addressed: ImageSource): ImageSource {
  if (addressed === NO_IMAGES) return files
  const held = new Set(files.names)
  return {
    names: [...files.names, ...addressed.names],
    problems: [
      ...files.problems,
      ...addressed.problems,
      ...addressed.names
        .filter((name) => held.has(name))
        .map((name) => `${name}: both in the zip and in images`),
    ],
    sent: [files.sent, addressed.sent],
    async load(used) {
      const loaded = [await files.load(used), await addressed.load(used)]
      return {
        images: loaded.flatMap(({ images }) => images),
        problems: loaded.flatMap(({ problems }) => problems),
      }
    },
  }
}

function answered({ outcome, refusal, content }: McpOutcome): Response {
  if (refusal)
    return json(400, {
      error: refusal.message.startsWith('This retry id already')
        ? 'This link already proposed another batch: ask for another link'
        : refusal.message,
      problems: refusal.issues,
    })
  if (!outcome || outcome.status === 'done') return json(400, { error: content, problems: [] })
  const { status, result, ...rest } = outcome
  const { noteIds, ...counts } = result as { noteIds?: unknown }
  return json(200, {
    ...(status === 'checked' ? { checked: true } : { proposed: !('closed' in rest) }),
    ...rest,
    ...('itemId' in rest ? { itemId: undefined, firstItemId: rest.itemId } : {}),
    ...counts,
    ...(noteIds === undefined ? {} : { noteIds }),
  })
}

export function createUploads<Caller>({
  uploads,
  net,
  sending,
  write,
}: {
  uploads: Uploads<Caller>
  net: ImageNet
  sending: Set<string>
  write(
    caller: Caller,
    input: Record<string, unknown>,
    source: ImageSource,
    requestId: string,
  ): Promise<McpOutcome>
}) {
  async function receive(caller: Caller, link: Link, request: Request, dir: string) {
    const path = join(dir, 'upload')
    const size = await spool(request, path)
    const source = await fileSource(path)
    try {
      const zipped = size >= 4 && Buffer.from(await source.read(0, 2)).toString() === 'PK'
      if (!zipped && size > MAX_NOTES_BYTES) throw new TooLarge()
      const { notes, images } = zipped
        ? await openNotesZip(source)
        : { notes: new Uint8Array(await readFile(path)), images: NO_IMAGES }
      const { images: addresses, retryId: _, ...batch } = batchIn(notes)
      return answered(
        await write(
          caller,
          {
            ...batch,
            ...(link.proposalId ? { proposalId: link.proposalId } : {}),
            ...(link.dryRun ? { dryRun: true } : {}),
          },
          both(images, addressedImages(addresses, net)),
          `upload:${link.id}`,
        ),
      )
    } finally {
      await source.close()
    }
  }

  return async (token: string, request: Request): Promise<Response> => {
    const given = uploads.check(token)
    if (given?.['purpose'] !== PURPOSE)
      return json(401, { error: 'This link has expired or isn’t valid: ask for another' })
    const link = given as unknown as Link
    const caller = await uploads.callerOf(link.userId, link.clientId)
    if (!caller) return json(401, { error: 'This client was disconnected from Keiko' })
    if (sending.has(link.userId)) return json(409, { error: BUSY })
    sending.add(link.userId)
    let dir: string | null = null
    try {
      dir = await mkdtemp(join(tmpdir(), 'keiko-upload-'))
      return await receive(caller, link, request, dir)
    } catch (error) {
      if (error instanceof UploadError) return json(400, { error: error.message, problems: [] })
      if (error instanceof TooLarge)
        return json(413, {
          error: `Too large: ${MAX_BATCH_BYTES / 1024 ** 2} MB at most for a zip, ${MAX_NOTES_BYTES / 1024 ** 2} MB for notes alone. Split it`,
        })
      console.error('An MCP upload failed', error)
      return json(500, { error: 'Something went wrong here: send it again' })
    } finally {
      sending.delete(link.userId)
      if (dir) await rm(dir, { recursive: true, force: true })
    }
  }
}
