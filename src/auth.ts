import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { t } from './i18n.ts'

const MAX_AGE = 180 * 24 * 60 * 60 // seconds
const WINDOW = 15 * 60 * 1000 // milliseconds
const MAX_FAILURES = 20

const digest = (value: string) => createHash('sha256').update(value).digest()
const same = (a: string, b: string) => timingSafeEqual(digest(a), digest(b))

/** An editor adds and corrects scores. An admin can also delete games. */
export type Role = 'editor' | 'admin'
export type Passcodes = Partial<Record<Role, string>>

/**
 * One shared passcode per role. The passcode also signs the cookie, so the cookie proves the role, and a new
 * passcode logs out everyone who used the old one.
 */
export function createAuth(passcodes: Passcodes) {
  if (passcodes.admin && passcodes.admin === passcodes.editor) {
    throw new Error('SHANGHAI_ADMIN_PASSCODE must be different from SHANGHAI_PASSCODE.')
  }
  const roles = (['admin', 'editor'] as const).flatMap((role) => {
    const passcode = passcodes[role]
    return passcode ? [{ role, passcode }] : []
  })
  let failures: number[] = []
  const sign = (expires: string, passcode: string) =>
    createHmac('sha256', `shanghai:${passcode}`).update(expires).digest('base64url')

  return {
    enabled: roles.length > 0,
    maxAge: MAX_AGE,
    /** Returns a cookie value, or why the login failed. */
    login(attempt: string): { token: string } | { error: string } {
      const now = Date.now()
      failures = failures.filter((time) => time > now - WINDOW)
      if (failures.length >= MAX_FAILURES) return { error: t().errors.attempts }
      const match = roles.find(({ passcode }) => same(attempt, passcode))
      if (!match) {
        failures.push(now)
        return { error: t().errors.passcode }
      }
      const expires = String(now + MAX_AGE * 1000)
      return { token: `${expires}.${sign(expires, match.passcode)}` }
    },
    role(token: string | undefined): Role | null {
      const [expires = '', signature = ''] = (token ?? '').split('.')
      if (!(Number(expires) > Date.now())) return null
      return roles.find(({ passcode }) => same(signature, sign(expires, passcode)))?.role ?? null
    },
  }
}
