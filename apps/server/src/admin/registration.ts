import { randomBytes } from 'node:crypto'
import type { Pool } from 'pg'

export const REGISTRATION_MODES = ['open', 'invite', 'closed'] as const
export type RegistrationMode = (typeof REGISTRATION_MODES)[number]

export type Refusal = 'registrationClosed' | 'inviteInvalid'

export const refusalMessages: Record<Refusal, string> = {
  registrationClosed: 'This server doesn’t take new accounts',
  inviteInvalid: 'This server takes new accounts by invite: this invite is used up or expired',
}

export interface Invite {
  id: string
  code: string
  label: string
  maxUses: number
  uses: number
  expiresAt: number | null
  createdAt: number
}

interface InviteRow {
  id: string
  code: string
  label: string
  max_uses: number
  uses: number
  expires_at: Date | null
  created_at: Date
}

const inviteOf = (row: InviteRow): Invite => ({
  id: row.id,
  code: row.code,
  label: row.label,
  maxUses: row.max_uses,
  uses: row.uses,
  expiresAt: row.expires_at?.getTime() ?? null,
  createdAt: row.created_at.getTime(),
})

const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

function newCode(): string {
  const letters = [...randomBytes(8)].map((byte) => CODE_LETTERS[byte % CODE_LETTERS.length])
  return `${letters.slice(0, 4).join('')}-${letters.slice(4).join('')}`
}

const usable = '(expires_at IS NULL OR expires_at > now()) AND uses < max_uses'

const FIRST_ADMIN = 'firstAdmin'
const MODE = 'registration'

export function createRegistration(pool: Pool, fixed: RegistrationMode | null) {
  async function setting(key: string): Promise<unknown> {
    const { rows } = await pool.query<{ value: unknown }>(
      'SELECT value FROM keiko_settings WHERE key = $1',
      [key],
    )
    return rows[0]?.value
  }

  async function mode(): Promise<RegistrationMode> {
    if (fixed) return fixed
    const stored = await setting(MODE)
    return REGISTRATION_MODES.find((known) => known === stored) ?? 'open'
  }

  const hasFirstAdmin = async () => (await setting(FIRST_ADMIN)) !== undefined

  async function modeForNew(): Promise<RegistrationMode> {
    return (await hasFirstAdmin()) ? mode() : 'open'
  }

  return {
    mode,
    modeForNew,
    locked: fixed !== null,

    async setMode(next: RegistrationMode): Promise<void> {
      await pool.query(
        `INSERT INTO keiko_settings (key, value) VALUES ($1, to_jsonb($2::text))
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
        [MODE, next],
      )
    },

    async check(invite: string | null): Promise<Refusal | null> {
      const current = await modeForNew()
      if (current === 'open') return null
      if (current === 'closed') return 'registrationClosed'
      if (!invite) return 'inviteInvalid'
      const found = await pool.query(`SELECT 1 FROM keiko_invites WHERE code = $1 AND ${usable}`, [
        invite.toUpperCase(),
      ])
      return found.rowCount === 0 ? 'inviteInvalid' : null
    },

    async admit(invite: string | null): Promise<Refusal | null> {
      const current = await modeForNew()
      if (current === 'open') return null
      if (current === 'closed') return 'registrationClosed'
      if (!invite) return 'inviteInvalid'
      const used = await pool.query(
        `UPDATE keiko_invites SET uses = uses + 1 WHERE code = $1 AND ${usable} RETURNING id`,
        [invite.toUpperCase()],
      )
      return used.rowCount === 0 ? 'inviteInvalid' : null
    },

    async claimFirstAdmin(userId: string): Promise<boolean> {
      const claimed = await pool.query(
        `INSERT INTO keiko_settings (key, value) VALUES ($1, to_jsonb($2::text))
         ON CONFLICT DO NOTHING RETURNING key`,
        [FIRST_ADMIN, userId],
      )
      if (claimed.rowCount === 0) return false
      await pool.query('INSERT INTO keiko_admins (user_id) VALUES ($1) ON CONFLICT DO NOTHING', [
        userId,
      ])
      return true
    },

    async isAdmin(userId: string): Promise<boolean> {
      const found = await pool.query('SELECT 1 FROM keiko_admins WHERE user_id = $1', [userId])
      return found.rowCount !== 0
    },

    async setAdmin(userId: string, admin: boolean): Promise<void> {
      if (admin) {
        await pool.query('INSERT INTO keiko_admins (user_id) VALUES ($1) ON CONFLICT DO NOTHING', [
          userId,
        ])
      } else {
        await pool.query('DELETE FROM keiko_admins WHERE user_id = $1', [userId])
      }
    },

    async invites(): Promise<Invite[]> {
      const { rows } = await pool.query<InviteRow>(
        'SELECT * FROM keiko_invites ORDER BY created_at DESC',
      )
      return rows.map(inviteOf)
    },

    async createInvite(invite: {
      id: string
      label: string
      maxUses: number
      expiresAt: number | null
    }): Promise<Invite> {
      await pool.query(
        `INSERT INTO keiko_invites (id, code, label, max_uses, expires_at)
         VALUES ($1, $2, $3, $4, $5) ON CONFLICT (id) DO NOTHING`,
        [
          invite.id,
          newCode(),
          invite.label,
          invite.maxUses,
          invite.expiresAt === null ? null : new Date(invite.expiresAt),
        ],
      )
      const { rows } = await pool.query<InviteRow>('SELECT * FROM keiko_invites WHERE id = $1', [
        invite.id,
      ])
      return inviteOf(rows[0]!)
    },

    async deleteInvite(id: string): Promise<void> {
      await pool.query('DELETE FROM keiko_invites WHERE id = $1', [id])
    },
  }
}

export type Registration = ReturnType<typeof createRegistration>
