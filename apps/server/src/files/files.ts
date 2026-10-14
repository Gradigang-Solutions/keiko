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
  hex,
  isFileHash,
  sha256,
  SMALL_FILE,
  type PackedFile,
} from '@keiko/core'
import type { Pool, PoolClient } from 'pg'

/** The pool, or a transaction's client. */
type Queryable = Pick<Pool | PoolClient, 'query'>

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
  /** How much a user may store, in bytes. Defaults to 5 GB. */
  quota?: number
}

/** What counts against the quota: the files recorded, and the uploads granted since. */
async function used(userId: string, db: Queryable): Promise<number> {
  const result = await db.query<{ used: string }>(
    `SELECT (SELECT COALESCE(SUM(size), 0) FROM keiko_files WHERE user_id = $1)
          + (SELECT COALESCE(SUM(size), 0) FROM keiko_file_grants WHERE user_id = $1) AS used`,
    [userId],
  )
  return Number(result.rows[0]?.used ?? 0)
}
/** Where a user's files live in the bucket. */
const prefixOf = (userId: string) => `users/${userId}/`
const keyOf = (userId: string, hash: string) => `${prefixOf(userId)}blobs/${hash}`

/** How long a signed upload or download URL works. */
const UPLOAD_TTL_S = 15 * 60
/**
 * How long after its URL expires a grant still counts: the store checks the expiry when an
 * upload starts, so one started just before can still be landing (the largest file on a slow
 * connection), and clocks differ a little between the server, Postgres and the store.
 */
const UPLOAD_GRACE_S = 60 * 60
const DOWNLOAD_TTL_S = 5 * 60

/**
 * Each user's files in the object store (server.md §5): content-addressed, under
 * `users/<userId>/blobs/<sha256>`, uploaded and downloaded straight from the store through
 * signed URLs. `keiko_files` records the files known to be there, so most checks don't ask
 * the store.
 */
export function createFiles(config: FilesConfig, pool: Pool) {
  const maxSize = config.maxSize ?? 200 * 1024 * 1024
  const quota = config.quota ?? 5 * 1024 * 1024 * 1024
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

  /** A file known to be stored: recorded, and no longer counted as a grant. */
  async function record(userId: string, hash: string, size: number, db: Queryable = pool) {
    await db.query(
      'INSERT INTO keiko_files (user_id, hash, size) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
      [userId, hash, size],
    )
    await db.query('DELETE FROM keiko_file_grants WHERE user_id = $1 AND hash = $2', [userId, hash])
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

  /**
   * Runs `work` in a transaction holding the user's quota lock: one user's checks and grants
   * happen one at a time, across server processes, so parallel uploads can't share the room.
   */
  async function locked<T>(userId: string, work: (db: Queryable) => Promise<T>): Promise<T> {
    const connection = await pool.connect()
    try {
      await connection.query('BEGIN')
      await connection.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
        `keiko_quota:${userId}`,
      ])
      const result = await work(connection)
      await connection.query('COMMIT')
      return result
    } catch (error) {
      await connection.query('ROLLBACK').catch(() => {})
      throw error
    } finally {
      connection.release()
    }
  }

  /**
   * Settles the user's expired grants: their URLs can't upload anymore, so the store says how
   * each ended. Landed, the file is recorded; not, the grant goes.
   */
  async function settle(userId: string, db: Queryable) {
    const expired = await db.query<{ hash: string }>(
      `SELECT hash FROM keiko_file_grants
       WHERE user_id = $1 AND expires_at + make_interval(secs => $2) <= now()`,
      [userId, UPLOAD_GRACE_S],
    )
    for (const { hash } of expired.rows) {
      const size = await stat(userId, hash)
      if (size === null) {
        await db.query('DELETE FROM keiko_file_grants WHERE user_id = $1 AND hash = $2', [
          userId,
          hash,
        ])
      } else await record(userId, hash, size, db)
    }
  }

  return {
    maxSize,
    quota,
    missing,

    /**
     * What the user stores and may store, and the largest file, in bytes (uploads under way
     * included).
     */
    usage(userId: string) {
      return locked(userId, async (db) => {
        await settle(userId, db)
        return { used: await used(userId, db), quota, maxSize }
      })
    },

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
     * A signed URL to upload the file with this hash and size, `exists` when it's stored
     * already, or `full` when it would take the user over their quota. The URL signs the size
     * and the hash, so the store refuses other bytes.
     */
    async upload(userId: string, hash: string, size: number) {
      if ((await missing(userId, [hash])).length === 0) return { exists: true as const }
      // Signed first, so the grant records when this very URL expires.
      const signedAt = new Date()
      const expiresAt = new Date(signedAt.getTime() + UPLOAD_TTL_S * 1000)
      const checksum = Buffer.from(hash, 'hex').toString('base64')
      const url = await sign(
        signer,
        new PutObjectCommand({
          Bucket: bucket,
          Key: keyOf(userId, hash),
          ContentLength: size,
          ChecksumSHA256: checksum,
        }),
        {
          expiresIn: UPLOAD_TTL_S,
          signingDate: signedAt,
          unhoistableHeaders: new Set(['x-amz-checksum-sha256']),
        },
      )
      // The grant counts until its file is known to be stored, or, its URL expired (and the
      // grace for an upload under way passed), the store says it never landed. Asked again, at
      // its largest size, until its newest URL expires. Refused, the URL is never handed out.
      const room = await locked(userId, async (db) => {
        await settle(userId, db)
        const before = await db.query<{ size: string }>(
          'SELECT size FROM keiko_file_grants WHERE user_id = $1 AND hash = $2',
          [userId, hash],
        )
        const extra = Math.max(0, size - Number(before.rows[0]?.size ?? 0))
        if ((await used(userId, db)) + extra > quota) return false
        await db.query(
          `INSERT INTO keiko_file_grants (user_id, hash, size, expires_at)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (user_id, hash) DO UPDATE
           SET size = GREATEST(keiko_file_grants.size, EXCLUDED.size),
               expires_at = GREATEST(keiko_file_grants.expires_at, EXCLUDED.expires_at)`,
          [userId, hash, size, expiresAt],
        )
        return true
      })
      if (!room) return { full: true as const }
      return { exists: false as const, url, headers: { 'x-amz-checksum-sha256': checksum } }
    },

    /**
     * Stores small files the device sends in one request (server.md §5), each checked against its
     * hash: those the user has already are skipped. `full` when the new ones would take the user
     * over their quota (none is stored then); `invalid` when a file isn't small or isn't the
     * file its hash names. The room is granted first, as for a signed upload, so a failure half
     * way leaves grants that settle.
     */
    async uploadBatch(userId: string, files: readonly PackedFile[]) {
      if (files.length > BATCH_FILES) return { invalid: 'Too many files in one batch' }
      for (const file of files) {
        if (!isFileHash(file.hash) || file.bytes.length > SMALL_FILE)
          return { invalid: 'Only small files go in a batch' }
        if (hex(sha256(file.bytes)) !== file.hash)
          return { invalid: `The bytes sent aren't the file ${file.hash}` }
      }
      const absent = new Set(await missing(userId, [...new Set(files.map((file) => file.hash))]))
      const fresh = files.filter((file) => absent.delete(file.hash))
      if (fresh.length === 0) return { stored: 0 }
      const expiresAt = new Date()
      const room = await locked(userId, async (db) => {
        await settle(userId, db)
        const size = fresh.reduce((sum, file) => sum + file.bytes.length, 0)
        if ((await used(userId, db)) + size > quota) return false
        for (const file of fresh) {
          await db.query(
            `INSERT INTO keiko_file_grants (user_id, hash, size, expires_at)
             VALUES ($1, $2, $3, $4)
             ON CONFLICT (user_id, hash) DO UPDATE
             SET size = GREATEST(keiko_file_grants.size, EXCLUDED.size)`,
            [userId, file.hash, file.bytes.length, expiresAt],
          )
        }
        return true
      })
      if (!room) return { full: true as const }
      for (let i = 0; i < fresh.length; i += 8) {
        await Promise.all(
          fresh.slice(i, i + 8).map(async (file) => {
            await internal.send(
              new PutObjectCommand({
                Bucket: bucket,
                Key: keyOf(userId, file.hash),
                Body: file.bytes,
                ContentLength: file.bytes.length,
                ChecksumSHA256: Buffer.from(file.hash, 'hex').toString('base64'),
              }),
            )
            await record(userId, file.hash, file.bytes.length)
          }),
        )
      }
      return { stored: fresh.length }
    },

    /**
     * The small files of `hashes` the user has, read from the store in one answer (server.md §5),
     * up to a batch's size: the others (large, not stored, or past the batch) are left out, for
     * the device to fetch by signed URL or ask again.
     */
    async downloadBatch(userId: string, hashes: readonly string[]): Promise<PackedFile[]> {
      const wanted = [...new Set(hashes)].filter(isFileHash).slice(0, BATCH_FILES)
      const known = await pool.query<{ hash: string; size: string }>(
        'SELECT hash, size FROM keiko_files WHERE user_id = $1 AND hash = ANY($2) AND size <= $3',
        [userId, wanted, SMALL_FILE],
      )
      const picked: string[] = []
      let total = 0
      for (const row of known.rows) {
        if (total + Number(row.size) > BATCH_BYTES) break
        total += Number(row.size)
        picked.push(row.hash)
      }
      const files: PackedFile[] = []
      for (let i = 0; i < picked.length; i += 8) {
        await Promise.all(
          picked.slice(i, i + 8).map(async (hash) => {
            const object = await internal.send(
              new GetObjectCommand({ Bucket: bucket, Key: keyOf(userId, hash) }),
            )
            const bytes = await object.Body?.transformToByteArray()
            if (bytes) files.push({ hash, bytes })
          }),
        )
      }
      return files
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
        await pool.query('DELETE FROM keiko_file_grants WHERE user_id = $1', [userId])
      }
    },
  }
}

export type Files = ReturnType<typeof createFiles>
