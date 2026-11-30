/**
 * Single source of truth for Expert public visibility & soft-delete semantics.
 *
 * - Suspended experts (`status === 'suspended'`) are hidden from the public directory,
 *   search, sitemap, service catalogs, service detail pages, and cannot accept new bookings.
 * - Soft-deleted experts (`isDeleted === true` or `status === 'deleted'`) are permanently
 *   hidden and archived, their slug is released via an archived suffix, and their services
 *   are marked inactive/deleted while keeping all database documents intact so historical
 *   bookings, payments, reviews, and financial analytics never fail.
 */

export interface ExpertVisibilityLike {
  status?: string | null
  isDeleted?: boolean | null
}

/**
 * MongoDB filter matching only experts who are publicly visible in the directory and catalog.
 */
export const PUBLIC_ACTIVE_EXPERT_FILTER: Record<string, any> = {
  isDeleted: { $ne: true },
  $or: [{ status: 'approved' }, { status: { $exists: false } }],
}

/**
 * Returns true if the expert is soft-deleted.
 */
export function isExpertDeleted(expert: ExpertVisibilityLike | null | undefined): boolean {
  if (!expert) return false
  return Boolean(expert.isDeleted) || expert.status === 'deleted'
}

/**
 * Returns true if the expert is suspended.
 */
export function isExpertSuspended(expert: ExpertVisibilityLike | null | undefined): boolean {
  if (!expert) return false
  return expert.status === 'suspended'
}

/**
 * Returns true if the expert (and their approved active services) should be publicly visible
 * and bookable on the marketplace.
 */
export function isExpertPubliclyActive(expert: ExpertVisibilityLike | null | undefined): boolean {
  if (!expert) return false
  if (isExpertDeleted(expert)) return false
  if (expert.status && expert.status !== 'approved') return false
  return true
}

/**
 * Generates an archived slug for a soft-deleted expert so their original slug is released.
 */
export function buildArchivedExpertSlug(slug: string, timestampMs: number = Date.now()): string {
  const cleanBase = String(slug || 'expert').replace(/_deleted_\d+$/, '')
  return `${cleanBase}_deleted_${timestampMs}`
}
