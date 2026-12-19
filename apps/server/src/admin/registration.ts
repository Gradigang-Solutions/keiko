import { randomBytes } from 'node:crypto'
import type { Pool } from 'pg'
import type { Settings } from './settings.ts'

export const REGISTRATION_MODES = ['open', 'invite', 'closed'] as const
export type RegistrationMode = (typeof REGISTRATION_MODES)[number]

export type Refusal = 'registrationClosed' | 'inviteInvalid'

export const SIGN_UP_METHODS = ['google', 'github', 'discord', 'passkey'] as const
type SignUpMethod = (typeof SIGN_UP_METHODS)[number]

export interface SignUp {
  method: string
  invite: string | null
}

export interface SignUpRules {
  methods: SignUpMethod[]
}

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
const METHODS = 'signUpMethods'

export function createRegistration(pool: Pool, settings: Settings, fixed: RegistrationMode | null) {
  const setting = settings.get

  async function rules(): Promise<SignUpRules> {
    const methods = await setting(METHODS)
    return {
      methods: Array.isArray(methods)
        ? SIGN_UP_METHODS.filter((method) => methods.includes(method))
        : [...SIGN_UP_METHODS],
    }
  }

  async function ruled({ method }: SignUp): Promise<Refusal | null> {
    const { methods } = await rules()
    return methods.some((allowed) => allowed === method) ? null : 'registrationClosed'
  }

  async function mode(): Promise<RegistrationMode> {
    if (fixed) return fixed
    const stored = await setting(MODE)
    return REGISTRATION_MODES.find((known) => known === stored) ?? 'open'
  }

  async function hasAdmin(): Promise<boolean> {
    const { rows } = await pool.query<{ any: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM keiko_admins)
        OR EXISTS (SELECT 1 FROM keiko_settings WHERE key = $1) AS any`,
      [FIRST_ADMIN],
    )
    return rows[0]!.any
  }

  return {
    mode,
    locked: fixed !== null,

    async signUpState(): Promise<{ mode: RegistrationMode; passkey: boolean }> {
      if (!(await hasAdmin())) return { mode: 'open', passkey: true }
      const { methods } = await rules()
      return { mode: await mode(), passkey: methods.includes('passkey') }
    },

    async setMode(next: RegistrationMode): Promise<void> {
      await pool.query(
        `INSERT INTO keiko_settings (key, value) VALUES ($1, to_jsonb($2::text))
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
        [MODE, next],
      )
    },

    rules,

    async setRules(next: Partial<SignUpRules>): Promise<void> {
      if (next.methods) await settings.set(METHODS, next.methods)
    },

    async check(signUp: SignUp): Promise<Refusal | null> {
      if (!(await hasAdmin())) return null
      const refusal = await ruled(signUp)
      if (refusal) return refusal
      const { invite } = signUp
      const current = await mode()
      if (current === 'open') return null
      if (current === 'closed') return 'registrationClosed'
      if (!invite) return 'inviteInvalid'
      const found = await pool.query(`SELECT 1 FROM keiko_invites WHERE code = $1 AND ${usable}`, [
        invite.toUpperCase(),
      ])
      return found.rowCount === 0 ? 'inviteInvalid' : null
    },

    async admit(signUp: SignUp): Promise<Refusal | null> {
      if (!(await hasAdmin())) return null
      const refusal = await ruled(signUp)
      if (refusal) return refusal
      const { invite } = signUp
      const current = await mode()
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
        `INSERT INTO keiko_settings (key, value)
         SELECT $1, to_jsonb($2::text) WHERE NOT EXISTS (SELECT 1 FROM keiko_admins)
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
      expiresAt: number | null
    }): Promise<Invite> {
      await pool.query(
        `INSERT INTO keiko_invites (id, code, label, max_uses, expires_at)
         VALUES ($1, $2, $3, 1, $4) ON CONFLICT (id) DO NOTHING`,
        [
          invite.id,
          newCode(),
          invite.label,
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

    async deleteSpentInvites(): Promise<number> {
      const { rowCount } = await pool.query(`DELETE FROM keiko_invites WHERE NOT (${usable})`)
      return rowCount ?? 0
    },
  }
}

export type Registration = ReturnType<typeof createRegistration>
