import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import type { Db } from './db.ts'
import { HttpError } from './http.ts'

const derive = promisify(scrypt) as (password: string, salt: Buffer, length: number) => Promise<Buffer>
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex')
/** How long a sign-in lasts before it expires. */
export const SESSION_DAYS = 60

export class Auth {
  db: Db
  /** Printed in the server's console, so only someone with access to it can claim the home. */
  setupCode: string
  failures = new Map<string, { count: number; until: number }>()

  constructor(db: Db, setupCode?: string) {
    this.db = db
    this.setupCode = setupCode ?? String(randomInt(1e8)).padStart(8, '0')
  }

  setupNeeded(): boolean {
    return !this.db.prepare('select 1 from users limit 1').get()
  }

  /**
   * Slows down guessing: 5 tries a minute from one address, and 30 from everywhere together, since an address can be faked.
   * A try counts before its password is checked, so sending many at once doesn't help.
   */
  attempt(who: string, limits: [string, number][] = [[who, 5], ['everyone', 30]]) {
    const now = Date.now()
    for (const [key, failure] of this.failures) if (failure.until <= now) this.failures.delete(key)
    if (limits.some(([key, limit]) => (this.failures.get(key)?.count ?? 0) >= limit)) throw new HttpError(429, 'Too many tries. Wait a minute and try again.')
    for (const [key] of limits) this.failures.set(key, { count: (this.failures.get(key)?.count ?? 0) + 1, until: now + 60_000 })
  }

  async setup(who: string, code: unknown, name: unknown, password: unknown): Promise<string> {
    if (!this.setupNeeded()) throw new HttpError(409, 'This home already has an owner. Sign in instead.')
    this.attempt(who, [[who, 5], ['setup', 10]])
    if (typeof code !== 'string' || !timingSafeEqual(Buffer.from(sha256(code.trim())), Buffer.from(sha256(this.setupCode)))) {
      throw new HttpError(403, "That setup code isn't right. It's in the server's console.")
    }
    if (typeof name !== 'string' || !name.trim() || name.length > 40) throw new HttpError(400, 'Enter your name.')
    if (typeof password !== 'string' || password.length < 10 || password.length > 200) throw new HttpError(400, 'Use a password with at least 10 characters.')
    const salt = randomBytes(16)
    const hash = await derive(password, salt, 32)
    // Checked again: two setups could have been waiting on scrypt together.
    if (!this.setupNeeded()) throw new HttpError(409, 'This home already has an owner. Sign in instead.')
    this.failures.delete(who)
    const { lastInsertRowid } = this.db.prepare('insert into users (name, salt, hash) values (?, ?, ?)').run(name.trim(), salt, hash)
    return this.startSession(Number(lastInsertRowid))
  }

  async login(who: string, name: unknown, password: unknown): Promise<string> {
    this.attempt(who)
    if (typeof name !== 'string' || typeof password !== 'string' || password.length > 200) throw new HttpError(400, 'Enter your name and password.')
    const user = this.db.prepare('select id, salt, hash from users where name = ?').get(name.trim()) as { id: number; salt: Uint8Array; hash: Uint8Array } | undefined
    const hash = await derive(password, Buffer.from(user?.salt ?? randomBytes(16)), 32)
    if (!user || !timingSafeEqual(hash, Buffer.from(user.hash))) throw new HttpError(401, "That name and password don't match.")
    this.failures.delete(who)
    return this.startSession(user.id)
  }

  startSession(userId: number): string {
    const token = randomBytes(32).toString('base64url')
    this.db.prepare('delete from sessions where expires < ?').run(Date.now())
    this.db.prepare('insert into sessions values (?, ?, ?)').run(sha256(token), userId, Date.now() + SESSION_DAYS * 86_400_000)
    return token
  }

  /** The signed-in user for a session token, or null if it is missing, unknown or expired. */
  user(token: string | undefined): { id: number; name: string } | null {
    if (!token) return null
    return (this.db.prepare('select u.id, u.name from sessions s join users u on u.id = s.user_id where s.token_hash = ? and s.expires > ?')
      .get(sha256(token), Date.now()) as { id: number; name: string } | undefined) ?? null
  }

  logout(token: string | undefined) {
    if (token) this.db.prepare('delete from sessions where token_hash = ?').run(sha256(token))
  }
}
