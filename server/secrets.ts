import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Settings } from './db.ts'

/**
 * Keeps the API key and the Home Assistant token encrypted in the database.
 * The key file sits next to it, so this protects a leaked database or backup
 * of it, not a machine that someone else controls.
 */
export class Secrets {
  key: Buffer
  settings: Settings
  constructor(dataDir: string, settings: Settings) {
    this.settings = settings
    const file = join(dataDir, 'secret.key')
    if (!existsSync(file)) writeFileSync(file, randomBytes(32), { mode: 0o600, flag: 'wx' })
    this.key = readFileSync(file)
  }
  set(name: string, value: string | null) {
    if (value === null) return this.settings.set(name, null)
    const iv = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', this.key, iv)
    cipher.setAAD(Buffer.from(name))
    const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
    this.settings.set(name, Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64'))
  }
  /** Returns null if nothing is saved under the name or it can't be decrypted. */
  get(name: string): string | null {
    const stored = this.settings.get(name)
    if (!stored) return null
    try {
      const sealed = Buffer.from(stored, 'base64')
      const decipher = createDecipheriv('aes-256-gcm', this.key, sealed.subarray(0, 12))
      decipher.setAAD(Buffer.from(name))
      decipher.setAuthTag(sealed.subarray(12, 28))
      return Buffer.concat([decipher.update(sealed.subarray(28)), decipher.final()]).toString('utf8')
    } catch {
      console.error(`Could not read the saved ${name}. Enter it again in Settings.`)
      return null
    }
  }
}
