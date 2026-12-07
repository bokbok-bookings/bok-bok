import { NextResponse } from 'next/server'
import { ObjectId } from 'mongodb'
import { getSession } from '@/lib/auth/session'
import {
  getNotificationLogsCollection,
  getPushSubscriptionsCollection,
  getUsersCollection,
} from '@/lib/db'
import { isWebPushConfigured, sendWebPushToSubscription } from '@/lib/push/web-push'

export const dynamic = 'force-dynamic'

function sanitizeRelativeUrl(raw?: string): string {
  const trimmed = (raw || '/').trim()
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed
  }
  return '/'
}

export async function GET() {
  try {
    const session = await getSession()
    if (!session?.userId) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }
    if (session.role !== 'admin') {
      return NextResponse.json({ success: false, error: 'Admin access required' }, { status: 403 })
    }

    const [subsCol, logsCol] = await Promise.all([
      getPushSubscriptionsCollection(),
      getNotificationLogsCollection(),
    ])

    const [activeSubs, recentBroadcasts] = await Promise.all([
      subsCol.find({ isActive: true }).project({ userId: 1, visitorId: 1, role: 1, device: 1 }).toArray(),
      logsCol
        .find({ type: 'ADMIN_BROADCAST' })
        .sort({ createdAt: -1 })
        .limit(20)
        .toArray(),
    ])

    const uniqueUserIds = new Set<string>()
    const uniqueClients = new Set<string>()
    const uniqueExperts = new Set<string>()
    const uniqueAdmins = new Set<string>()
    const uniqueGuests = new Set<string>()

    for (const sub of activeSubs) {
      const uid = sub.userId?.toString()
      if (uid) {
        uniqueUserIds.add(uid)
        if (sub.role === 'client') uniqueClients.add(uid)
        else if (sub.role === 'expert') uniqueExperts.add(uid)
        else if (sub.role === 'admin') uniqueAdmins.add(uid)
      } else {
        uniqueGuests.add(sub.visitorId || sub._id?.toString() || 'guest')
      }
    }

    return NextResponse.json({
      success: true,
      configured: isWebPushConfigured(),
      stats: {
        totalDevices: activeSubs.length,
        uniqueUsers: uniqueUserIds.size + uniqueGuests.size,
        clients: uniqueClients.size,
        experts: uniqueExperts.size,
        admins: uniqueAdmins.size,
        guests: uniqueGuests.size,
      },
      recentBroadcasts: recentBroadcasts.map((log) => ({
        id: log._id?.toString(),
        title: log.title,
        body: log.body,
        url: log.url,
        status: log.status,
        deliveredCount: log.deliveredCount,
        failedCount: log.failedCount,
        reason: log.reason || null,
        createdAt: log.createdAt,
      })),
    })
  } catch (error: any) {
    console.error('[API /api/admin/notifications GET] Error:', error)
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to load push stats' },
      { status: 500 },
    )
  }
}

export async function POST(request: Request) {
  try {
    const session = await getSession()
    if (!session?.userId) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }
    if (session.role !== 'admin') {
      return NextResponse.json({ success: false, error: 'Admin access required' }, { status: 403 })
    }

    if (!isWebPushConfigured()) {
      return NextResponse.json(
        { success: false, error: 'Web Push VAPID keys are not configured on the server.' },
        { status: 503 },
      )
    }

    const body = await request.json().catch(() => ({}))
    const audience = String(body.audience || 'all') as
      | 'all'
      | 'clients'
      | 'experts'
      | 'admins'
      | 'guests'
      | 'email'
    const targetEmail = typeof body.targetEmail === 'string' ? body.targetEmail.trim().toLowerCase() : ''
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 120) : ''
    const messageBody = typeof body.body === 'string' ? body.body.trim().slice(0, 300) : ''
    const titleAr = typeof body.titleAr === 'string' ? body.titleAr.trim().slice(0, 120) : ''
    const bodyAr = typeof body.bodyAr === 'string' ? body.bodyAr.trim().slice(0, 300) : ''
    const safeUrl = sanitizeRelativeUrl(body.url)

    if (!title || !messageBody) {
      return NextResponse.json(
        { success: false, error: 'Title and message body are required.' },
        { status: 400 },
      )
    }

    const [subsCol, usersCol, logsCol] = await Promise.all([
      getPushSubscriptionsCollection(),
      getUsersCollection(),
      getNotificationLogsCollection(),
    ])

    const filter: Record<string, any> = { isActive: true }

    if (audience === 'clients') {
      filter.role = 'client'
    } else if (audience === 'experts') {
      filter.role = 'expert'
    } else if (audience === 'admins') {
      filter.role = 'admin'
    } else if (audience === 'guests') {
      filter.role = 'guest'
    } else if (audience === 'email') {
      if (!targetEmail) {
        return NextResponse.json(
          { success: false, error: 'Target user email is required for single-user sends.' },
          { status: 400 },
        )
      }
      const userDoc = await usersCol.findOne(
        { email: targetEmail },
        { projection: { _id: 1 } },
      )
      if (!userDoc?._id) {
        return NextResponse.json(
          { success: false, error: `No user found with email ${targetEmail}` },
          { status: 404 },
        )
      }
      filter.userId = userDoc._id
    }

    const subscriptions = await subsCol.find(filter).toArray()

    if (subscriptions.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: 'No active subscribed devices found for the selected audience.',
        },
        { status: 400 },
      )
    }

    // Respect user-level pushEnabled preference for logged-in users (guests are enabled by default)
    const uniqueUserIds = Array.from(
      new Set(
        subscriptions
          .map((s) => s.userId?.toString())
          .filter((id): id is string => Boolean(id)),
      ),
    )
    const users =
      uniqueUserIds.length > 0
        ? await usersCol
            .find(
              { _id: { $in: uniqueUserIds.map((id) => new ObjectId(id)) } },
              { projection: { _id: 1, notificationPreferences: 1 } },
            )
            .toArray()
        : []

    const userPrefsMap = new Map(
      users.map((u) => [u._id.toString(), u.notificationPreferences]),
    )

    const eligibleSubs = subscriptions.filter((sub) => {
      if (!sub.userId) return true
      const prefs = userPrefsMap.get(sub.userId.toString())
      return prefs?.pushEnabled !== false
    })

    if (eligibleSubs.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: 'All matching subscribers have push notifications disabled in their preferences.',
        },
        { status: 400 },
      )
    }

    const tag = `admin-broadcast-${Date.now()}`
    let deliveredCount = 0
    let failedCount = 0
    let expiredRemoved = 0

    // Send in batches of 25 to avoid overwhelming serverless sockets
    const BATCH_SIZE = 25
    for (let i = 0; i < eligibleSubs.length; i += BATCH_SIZE) {
      const batch = eligibleSubs.slice(i, i + BATCH_SIZE)
      const results = await Promise.all(
        batch.map((sub) => {
          const prefs = sub.userId ? userPrefsMap.get(sub.userId.toString()) : undefined
          const lang: 'en' | 'ar' =
            sub.language || prefs?.preferredLanguage || 'en'
          const finalTitle = lang === 'ar' && titleAr ? titleAr : title
          const finalBody = lang === 'ar' && bodyAr ? bodyAr : messageBody
          const localizedUrl =
            lang === 'ar' && !safeUrl.startsWith('/ar')
              ? safeUrl === '/'
                ? '/ar'
                : `/ar${safeUrl}`
              : safeUrl

          return sendWebPushToSubscription(sub, {
            title: finalTitle,
            body: finalBody,
            url: localizedUrl,
            tag,
            type: 'ADMIN_BROADCAST',
            dir: lang === 'ar' ? 'rtl' : 'ltr',
            lang,
          })
        }),
      )

      for (const r of results) {
        if (r.success) deliveredCount++
        else {
          failedCount++
          if (r.expired) expiredRemoved++
        }
      }
    }

    const targetedUsers = new Set(
      eligibleSubs.map((s) => s.userId?.toString() || s.visitorId || s.endpoint),
    ).size

    await logsCol
      .insertOne({
        userId: new ObjectId(session.userId),
        type: 'ADMIN_BROADCAST',
        channel: 'push',
        title,
        body: messageBody,
        url: safeUrl,
        status: deliveredCount > 0 ? 'sent' : 'failed',
        deliveredCount,
        failedCount,
        reason: `audience:${audience}${audience === 'email' ? `:${targetEmail}` : ''}`,
        createdAt: new Date(),
      })
      .catch((err) => console.warn('[Admin Broadcast] Log insert failed:', err))

    return NextResponse.json({
      success: true,
      targetedUsers,
      targetedDevices: eligibleSubs.length,
      deliveredCount,
      failedCount,
      expiredRemoved,
    })
  } catch (error: any) {
    console.error('[API /api/admin/notifications POST] Error:', error)
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to send broadcast notification' },
      { status: 500 },
    )
  }
}
