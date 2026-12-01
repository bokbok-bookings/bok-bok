import 'server-only'
import { ObjectId } from 'mongodb'
import {
  getSubscriptionsCollection,
  getSubscriptionInvoicesCollection,
  getSubscriptionLogsCollection,
  toObjectId,
  type SubscriptionDoc,
  type SubscriptionInvoiceDoc,
  type SubscriptionLogDoc,
  type SubscriptionLogEvent,
  type SubscriptionLogActor,
  type SubscriptionStatus,
} from '@/lib/db'

/**
 * Fetch a single expert's subscription document (single source of truth).
 */
export async function getExpertSubscription(
  expertId: ObjectId | string | null | undefined,
): Promise<SubscriptionDoc | null> {
  if (!expertId) return null
  const oid = typeof expertId === 'string' ? toObjectId(expertId) : expertId
  if (!oid) return null
  const col = await getSubscriptionsCollection()
  return col.findOne({ expertId: oid })
}

/**
 * Batch-populate subscriptions for multiple experts in a single indexed `$in` query.
 * Returns a Map keyed by `expertId.toString()`.
 */
export async function getExpertSubscriptionMap(
  expertIds: Array<ObjectId | string>,
): Promise<Map<string, SubscriptionDoc>> {
  const map = new Map<string, SubscriptionDoc>()
  if (!expertIds || expertIds.length === 0) return map

  const uniqueOids: ObjectId[] = []
  const seen = new Set<string>()
  for (const id of expertIds) {
    if (!id) continue
    const oid = typeof id === 'string' ? toObjectId(id) : id
    if (!oid) continue
    const hex = oid.toString()
    if (!seen.has(hex)) {
      seen.add(hex)
      uniqueOids.push(oid)
    }
  }

  if (uniqueOids.length === 0) return map

  const col = await getSubscriptionsCollection()
  const docs = await col.find({ expertId: { $in: uniqueOids } }).toArray()
  for (const doc of docs) {
    map.set(doc.expertId.toString(), doc)
  }
  return map
}

/**
 * Append an immutable audit log entry for an expert's subscription lifecycle.
 */
export async function logSubscriptionEvent(params: {
  expertId: ObjectId | string
  subscriptionId?: ObjectId | string
  invoiceId?: ObjectId | string
  event: SubscriptionLogEvent
  actor: SubscriptionLogActor
  actorId?: ObjectId | string
  fromStatus?: SubscriptionStatus | 'none'
  toStatus?: SubscriptionStatus
  amountEGP?: number
  message: string
  metadata?: Record<string, unknown>
  createdAt?: Date
}): Promise<void> {
  try {
    const expertOid =
      typeof params.expertId === 'string' ? toObjectId(params.expertId) : params.expertId
    if (!expertOid) return

    const col = await getSubscriptionLogsCollection()
    const doc: SubscriptionLogDoc = {
      expertId: expertOid,
      ...(params.subscriptionId
        ? {
            subscriptionId:
              typeof params.subscriptionId === 'string'
                ? toObjectId(params.subscriptionId)
                : params.subscriptionId,
          }
        : {}),
      ...(params.invoiceId
        ? {
            invoiceId:
              typeof params.invoiceId === 'string'
                ? toObjectId(params.invoiceId)
                : params.invoiceId,
          }
        : {}),
      event: params.event,
      actor: params.actor,
      ...(params.actorId
        ? {
            actorId:
              typeof params.actorId === 'string' ? toObjectId(params.actorId) : params.actorId,
          }
        : {}),
      ...(params.fromStatus !== undefined ? { fromStatus: params.fromStatus } : {}),
      ...(params.toStatus !== undefined ? { toStatus: params.toStatus } : {}),
      ...(typeof params.amountEGP === 'number' ? { amountEGP: params.amountEGP } : {}),
      message: params.message,
      ...(params.metadata ? { metadata: params.metadata } : {}),
      createdAt: params.createdAt ?? new Date(),
    }

    await col.insertOne(doc)
  } catch (err) {
    // Audit logging must never crash a payment/renewal critical path
    console.error('[Subscription Log Error]:', err)
  }
}

export async function getExpertSubscriptionLogs(
  expertId: ObjectId | string,
  limit = 50,
): Promise<SubscriptionLogDoc[]> {
  const oid = typeof expertId === 'string' ? toObjectId(expertId) : expertId
  if (!oid) return []
  const col = await getSubscriptionLogsCollection()
  return col.find({ expertId: oid }).sort({ createdAt: -1 }).limit(limit).toArray()
}

export async function getExpertSubscriptionInvoices(
  expertId: ObjectId | string,
  limit = 30,
): Promise<SubscriptionInvoiceDoc[]> {
  const oid = typeof expertId === 'string' ? toObjectId(expertId) : expertId
  if (!oid) return []
  const col = await getSubscriptionInvoicesCollection()
  return col.find({ expertId: oid }).sort({ createdAt: -1 }).limit(limit).toArray()
}
