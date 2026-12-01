/**
 * AES-256-GCM encryption for vaulted Kashier card tokens stored in MongoDB.
 *
 * Uses `SUBSCRIPTION_TOKEN_KEY` env var (hex/base64/passphrase hashed to 32 bytes).
 * Never exposes plaintext tokens to client APIs or logs.
 */
import crypto from 'crypto'

const ALGO = 'aes-256-gcm'
const IV_BYTES = 12
const VERSION_PREFIX = 'v1:'

function deriveKey(secretOverride?: string): Buffer {
  const raw =
    secretOverride ||
    process.env.SUBSCRIPTION_TOKEN_KEY ||
    process.env.KASHIER_SECRET_KEY ||
    process.env.JWT_SECRET

  if (!raw) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('SUBSCRIPTION_TOKEN_KEY must be configured in production')
    }
    return crypto.createHash('sha256').update('bokbok-dev-token-key').digest()
  }

  return crypto.createHash('sha256').update(raw.trim(), 'utf8').digest()
}

export function encryptCardToken(plaintext: string, secretOverride?: string): string {
  const key = deriveKey(secretOverride)
  const iv = crypto.randomBytes(IV_BYTES)
  const cipher = crypto.createCipheriv(ALGO, key, iv)
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  const authTag = cipher.getAuthTag()
  return `${VERSION_PREFIX}${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`
}

export function decryptCardToken(ciphertext: string, secretOverride?: string): string {
  if (!ciphertext || !ciphertext.startsWith(VERSION_PREFIX)) {
    throw new Error('Invalid encrypted card token format')
  }
  const rest = ciphertext.slice(VERSION_PREFIX.length)
  const parts = rest.split(':')
  if (parts.length !== 3) {
    throw new Error('Malformed encrypted card token')
  }

  const [ivB64, tagB64, dataB64] = parts
  const key = deriveKey(secretOverride)
  const iv = Buffer.from(ivB64, 'base64')
  const authTag = Buffer.from(tagB64, 'base64')
  const encrypted = Buffer.from(dataB64, 'base64')

  const decipher = crypto.createDecipheriv(ALGO, key, iv)
  decipher.setAuthTag(authTag)
  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()])
  return decrypted.toString('utf8')
}
