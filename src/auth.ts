import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { t } from './i18n.ts'

const MAX_AGE = 180 * 24 * 60 * 60 // seconds
const WINDOW = 15 * 60 * 1000 // milliseconds
const MAX_FAILURES = 20

const digest = (value: string) => createHash('sha256').update(value).digest()
const same = (a: string, b: string) => timingSafeEqual(digest(a), digest(b))

/** One shared passcode. A new passcode logs everyone out, because it also signs the cookies. */
export function createAuth(passcode: string | undefined) {
  let failures: number[] = []
  const sign = (expires: string) =>
    createHmac('sha256', `shanghai:${passcode}`).update(expires).digest('base64url')

  return {
    enabled: Boolean(passcode),
    maxAge: MAX_AGE,
    /** Returns a cookie value, or why the login failed. */
    login(attempt: string): { token: string } | { error: string } {
      const now = Date.now()
      failures = failures.filter((time) => time > now - WINDOW)
      if (failures.length >= MAX_FAILURES) return { error: t().errors.attempts }
      if (!passcode || !same(attempt, passcode)) {
        failures.push(now)
        return { error: t().errors.passcode }
      }
      const expires = String(now + MAX_AGE * 1000)
      return { token: `${expires}.${sign(expires)}` }
    },
    check(token: string | undefined): boolean {
      if (!passcode || !token) return false
      const [expires = '', signature = ''] = token.split('.')
      return same(signature, sign(expires)) && Number(expires) > Date.now()
    },
  }
}
