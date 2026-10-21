import {
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutBucketCorsCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import {
  BATCH_BYTES,
  BATCH_FILES,
  FILE_MAX_SIZE,
  hex,
  isFileHash,
  sha256,
  SMALL_FILE,
  type PackedFile,
} from '@keiko/core'

export interface FilesConfig {
  endpoint: string
  /** As browsers reach it: signed URLs use it. */
  publicEndpoint: string
  region: string
  bucket: string
  accessKeyId: string
  secretAccessKey: string
  /** Per file, not an account total. */
  maxSize?: number
}

const prefixOf = (userId: string) => `users/${userId}/`
const keyOf = (userId: string, hash: string) => `${prefixOf(userId)}blobs/${hash}`

const UPLOAD_TTL_S = 15 * 60
const DOWNLOAD_TTL_S = 5 * 60

// Content-addressed, with no record kept: rows hold the references, as with Anki's media folder.
export function createFiles(config: FilesConfig) {
  const maxSize = config.maxSize ?? FILE_MAX_SIZE
  const client = (endpoint: string) =>
    new S3Client({
      endpoint,
      region: config.region,
      forcePathStyle: true,
      credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
      // Non-AWS stores: checksums only where S3 requires them (and where we sign them).
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    })
  const internal = client(config.endpoint)
  // The store may sit under a path behind a proxy that strips it, and checks a signature against
  // the path it receives: URLs are signed for the domain alone, the path put in afterwards.
  const publicUrl = new URL(config.publicEndpoint)
  const publicPath = publicUrl.pathname.replace(/\/+$/, '')
  const signer = client(publicUrl.origin)
  const sign: typeof getSignedUrl = async (...args) => {
    const url = new URL(await getSignedUrl(...args))
    url.pathname = `${publicPath}${url.pathname}`
    return url.toString()
  }
  const { bucket } = config

  async function stat(userId: string, hash: string): Promise<number | null> {
    try {
      const head = await internal.send(
        new HeadObjectCommand({ Bucket: bucket, Key: keyOf(userId, hash) }),
      )
      return head.ContentLength ?? 0
    } catch (error) {
      const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata
      if (status?.httpStatusCode === 404) return null
      throw error
    }
  }

  return {
    maxSize,

    async check() {
      await internal.send(new HeadBucketCommand({ Bucket: bucket }))
    },

    async allowOrigins(origins: readonly string[]) {
      await internal.send(
        new PutBucketCorsCommand({
          Bucket: bucket,
          CORSConfiguration: {
            CORSRules: [
              {
                AllowedOrigins: [...origins],
                AllowedMethods: ['GET', 'PUT', 'HEAD'],
                AllowedHeaders: ['*'],
                ExposeHeaders: ['ETag'],
                MaxAgeSeconds: 3600,
              },
            ],
          },
        }),
      )
    },

    // The URL signs the size and the hash, so the store refuses other bytes.
    async upload(userId: string, hash: string, size: number) {
      if ((await stat(userId, hash)) !== null) return { exists: true as const }
      const checksum = Buffer.from(hash, 'hex').toString('base64')
      const url = await sign(
        signer,
        new PutObjectCommand({
          Bucket: bucket,
          Key: keyOf(userId, hash),
          ContentLength: size,
          ChecksumSHA256: checksum,
        }),
        { expiresIn: UPLOAD_TTL_S, unhoistableHeaders: new Set(['x-amz-checksum-sha256']) },
      )
      return { exists: false as const, url, headers: { 'x-amz-checksum-sha256': checksum } }
    },

    async uploadBatch(userId: string, files: readonly PackedFile[]) {
      if (files.length > BATCH_FILES) return { invalid: 'Too many files in one batch' }
      for (const file of files) {
        if (!isFileHash(file.hash) || file.bytes.length > SMALL_FILE)
          return { invalid: 'Only small files go in a batch' }
        if (hex(sha256(file.bytes)) !== file.hash)
          return { invalid: `The bytes sent aren't the file ${file.hash}` }
      }
      const fresh = [...new Map(files.map((file) => [file.hash, file])).values()]
      for (let i = 0; i < fresh.length; i += 8) {
        await Promise.all(
          fresh.slice(i, i + 8).map((file) =>
            internal.send(
              new PutObjectCommand({
                Bucket: bucket,
                Key: keyOf(userId, file.hash),
                Body: file.bytes,
                ContentLength: file.bytes.length,
                ChecksumSHA256: Buffer.from(file.hash, 'hex').toString('base64'),
              }),
            ),
          ),
        )
      }
      return { stored: fresh.length }
    },

    // Those left out (large, not stored, past the batch) are fetched by signed URL or asked again.
    async downloadBatch(
      userId: string,
      wanted: readonly { hash: string; size: number }[],
    ): Promise<PackedFile[]> {
      const picked: string[] = []
      let total = 0
      for (const { hash, size } of new Map(wanted.map((file) => [file.hash, file])).values()) {
        if (!isFileHash(hash) || size > SMALL_FILE || picked.length >= BATCH_FILES) continue
        if (total + size > BATCH_BYTES) break
        total += size
        picked.push(hash)
      }
      const files: PackedFile[] = []
      for (let i = 0; i < picked.length; i += 8) {
        await Promise.all(
          picked.slice(i, i + 8).map(async (hash) => {
            try {
              const object = await internal.send(
                new GetObjectCommand({ Bucket: bucket, Key: keyOf(userId, hash) }),
              )
              const bytes = await object.Body?.transformToByteArray()
              // A size the device had wrong never makes the answer larger than a batch.
              if (bytes && bytes.length <= SMALL_FILE) files.push({ hash, bytes })
            } catch (error) {
              // Not stored (yet): left out, as the device expects.
              const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata
              if (status?.httpStatusCode !== 404) throw error
            }
          }),
        )
      }
      return files
    },

    // Not checked against the store: one not uploaded yet answers 404 until it arrives.
    async downloads(userId: string, hashes: readonly string[]) {
      const urls: Record<string, string> = {}
      for (const hash of new Set(hashes)) {
        if (!isFileHash(hash)) continue
        urls[hash] = await sign(
          signer,
          new GetObjectCommand({ Bucket: bucket, Key: keyOf(userId, hash) }),
          { expiresIn: DOWNLOAD_TTL_S },
        )
      }
      return urls
    },

    // A device uploads a file before pushing the rows that use it, so a recent one may be about to
    // be used. One deleted while still wanted comes back with the next push that needs it.
    async deleteUnreferenced(userId: string, keep: ReadonlySet<string>, before: number) {
      const prefix = `${prefixOf(userId)}blobs/`
      const gone: string[] = []
      let token: string | undefined
      do {
        const page = await internal.send(
          new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: token }),
        )
        for (const object of page.Contents ?? []) {
          const hash = object.Key?.slice(prefix.length)
          if (!hash || keep.has(hash)) continue
          if ((object.LastModified?.getTime() ?? Infinity) >= before) continue
          gone.push(object.Key!)
        }
        token = page.IsTruncated ? page.NextContinuationToken : undefined
      } while (token)
      for (let i = 0; i < gone.length; i += 1000) {
        const deleted = await internal.send(
          new DeleteObjectsCommand({
            Bucket: bucket,
            Delete: { Objects: gone.slice(i, i + 1000).map((Key) => ({ Key })), Quiet: true },
          }),
        )
        if (deleted.Errors?.length)
          throw new Error(`Couldn't delete ${deleted.Errors.length} files`)
      }
      return gone.length
    },

    async deleteUser(userId: string) {
      let token: string | undefined
      do {
        const page = await internal.send(
          new ListObjectsV2Command({
            Bucket: bucket,
            Prefix: prefixOf(userId),
            ...(token ? { ContinuationToken: token } : {}),
          }),
        )
        const keys = (page.Contents ?? []).flatMap((object) =>
          object.Key ? [{ Key: object.Key }] : [],
        )
        if (keys.length > 0) {
          const deleted = await internal.send(
            new DeleteObjectsCommand({
              Bucket: bucket,
              Delete: { Objects: keys, Quiet: true },
            }),
          )
          // A batch answers 200 with the keys it couldn't delete: failing lets a retry finish the job.
          if (deleted.Errors?.length) {
            throw new Error(`${deleted.Errors.length} files of ${userId} couldn't be deleted`)
          }
        }
        token = page.IsTruncated ? page.NextContinuationToken : undefined
      } while (token)
    },
  }
}

export type Files = ReturnType<typeof createFiles>
