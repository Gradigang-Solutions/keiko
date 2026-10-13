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
import { isFileHash } from '@keiko/core'
import type { Pool } from 'pg'

export interface FilesConfig {
  /** The object store as the server reaches it (Garage inside the stack). */
  endpoint: string
  /** The same store as browsers reach it: signed URLs use it (server.md §5). */
  publicEndpoint: string
  region: string
  bucket: string
  accessKeyId: string
  secretAccessKey: string
  /** The largest file, in bytes. Defaults to 200 MB. */
  maxSize?: number
}

/** Where a user's files live in the bucket. */
const prefixOf = (userId: string) => `users/${userId}/`
const keyOf = (userId: string, hash: string) => `${prefixOf(userId)}blobs/${hash}`

/** How long a signed upload or download URL works. */
const UPLOAD_TTL_S = 15 * 60
const DOWNLOAD_TTL_S = 5 * 60

/**
 * Each user's files in the object store (server.md §5): content-addressed, under
 * `users/<userId>/blobs/<sha256>`, uploaded and downloaded straight from the store through
 * signed URLs. `keiko_files` records the files known to be there, so most checks don't ask
 * the store.
 */
export function createFiles(config: FilesConfig, pool: Pool) {
  const maxSize = config.maxSize ?? 200 * 1024 * 1024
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
  // The store may sit under a path of a public domain (`https://app.example/files`) behind a
  // proxy that strips it. The store checks a signature against the path it receives, so URLs
  // are signed for the domain alone and the path goes in afterwards.
  const publicUrl = new URL(config.publicEndpoint)
  const publicPath = publicUrl.pathname.replace(/\/+$/, '')
  const signer = client(publicUrl.origin)
  const sign: typeof getSignedUrl = async (...args) => {
    const url = new URL(await getSignedUrl(...args))
    url.pathname = `${publicPath}${url.pathname}`
    return url.toString()
  }
  const { bucket } = config

  /** The file's size in the store, or null when it isn't there. */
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

  async function record(userId: string, hash: string, size: number) {
    await pool.query(
      'INSERT INTO keiko_files (user_id, hash, size) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
      [userId, hash, size],
    )
  }

  /** Of `hashes`, those the user hasn't uploaded (an id that isn't a hash never is). */
  async function missing(userId: string, hashes: readonly string[]): Promise<string[]> {
    const valid = hashes.filter(isFileHash)
    const known = await pool.query<{ hash: string }>(
      'SELECT hash FROM keiko_files WHERE user_id = $1 AND hash = ANY($2)',
      [userId, valid],
    )
    const recorded = new Set(known.rows.map((row) => row.hash))
    const absent = hashes.filter((hash) => !isFileHash(hash))
    // The others may have been uploaded since: the store says, a few at a time.
    const unknown = valid.filter((hash) => !recorded.has(hash))
    for (let i = 0; i < unknown.length; i += 16) {
      await Promise.all(
        unknown.slice(i, i + 16).map(async (hash) => {
          const size = await stat(userId, hash)
          if (size === null) absent.push(hash)
          else await record(userId, hash, size)
        }),
      )
    }
    return absent
  }

  return {
    maxSize,
    missing,

    /** Throws unless the store answers and holds the bucket (the health check). */
    async check() {
      await internal.send(new HeadBucketCommand({ Bucket: bucket }))
    },

    /** Lets the app's origins upload and download straight from the store, set at start. */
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

    /**
     * A signed URL to upload the file with this hash and size, or `exists` when it's stored
     * already. The URL signs the size and the hash, so the store refuses other bytes.
     */
    async upload(userId: string, hash: string, size: number) {
      if ((await missing(userId, [hash])).length === 0) return { exists: true as const }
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

    /** Signed download URLs for the files of `hashes` the user has; the others are left out. */
    async downloads(userId: string, hashes: readonly string[]) {
      const absent = new Set(await missing(userId, hashes))
      const urls: Record<string, string> = {}
      for (const hash of new Set(hashes)) {
        if (absent.has(hash)) continue
        urls[hash] = await sign(
          signer,
          new GetObjectCommand({ Bucket: bucket, Key: keyOf(userId, hash) }),
          { expiresIn: DOWNLOAD_TTL_S },
        )
      }
      return urls
    },

    /** Deletes every file of a user (account deletion: server.md §3.5). */
    async deleteUser(userId: string) {
      try {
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
            // A batch answers 200 with the keys it couldn't delete: the account's deletion
            // fails, so deleting it again finishes the job (it lists the prefix, not records).
            if (deleted.Errors?.length) {
              throw new Error(`${deleted.Errors.length} files of ${userId} couldn't be deleted`)
            }
          }
          token = page.IsTruncated ? page.NextContinuationToken : undefined
        } while (token)
      } finally {
        // Once the deletion stops, finished or failed, the records go: those recorded while it
        // ran too (other devices still check files until the account is gone). A file it left
        // is found in the store again when next checked.
        await pool.query('DELETE FROM keiko_files WHERE user_id = $1', [userId])
      }
    },
  }
}

export type Files = ReturnType<typeof createFiles>
