import 'server-only'
import crypto from 'crypto'
import { getSession } from '@/lib/auth/session'

export function safeSecretEqual(
  provided: string | null | undefined,
  expected: string | undefined,
): boolean {
  if (!provided || !expected) return false
  const bufA = Buffer.from(provided, 'utf-8')
  const bufB = Buffer.from(expected, 'utf-8')
  if (bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

/**
 * Authorizes a cron endpoint via either:
 * 1. Vercel Cron `Authorization: Bearer <CRON_SECRET>` header (or `?secret=` query param)
 * 2. Authenticated admin session (for manual admin triggers)
 */
export async function isCronAuthorized(request: Request): Promise<boolean> {
  const { searchParams } = new URL(request.url)
  const authHeader = request.headers.get('authorization')
  const secret =
    (authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null) ||
    searchParams.get('secret')

  if (safeSecretEqual(secret, process.env.CRON_SECRET)) {
    return true
  }

  const session = await getSession()
  return session?.role === 'admin'
}
