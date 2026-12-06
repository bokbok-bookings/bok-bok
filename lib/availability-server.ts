import { ObjectId } from 'mongodb'
import {
  type AvailabilitySettings,
  type DaySchedule,
  type BreakInterval,
  type DayAvailability,
  type TimeSlot,
  type DateOverrideItem,
  DEFAULT_WEEKLY_SCHEDULE,
  DEFAULT_SLOT_INTERVAL,
  timeToMinutes,
  minutesToTime,
} from '@/lib/data/availability'
import {
  getSettingsCollection,
  getDateOverridesCollection,
  getBookingsCollection,
  getExpertsCollection,
  withRetry,
  toObjectId,
  type BookingDoc,
  type ExpertDoc,
  type ExpertItem,
} from '@/lib/db'
import {
  loadExpertSettings,
  loadExpertOverrides,
  resolveExpertId,
} from '@/lib/availability-store'
import { EXPERTS } from '@/lib/data/experts'
import { computeSessionBounds } from '@/lib/email/scheduler'

export interface EffectiveDayInfo {
  isOpen: boolean
  startTime: string
  endTime: string
  breaks: BreakInterval[]
  reason?: string
}

function toISODate(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function getExpertSettingsKey(expertId: string): string {
  return `availability_schedule_${expertId}`
}

/**
 * Resolve expert ID to an ObjectId from MongoDB Atlas
 */
export async function getCanonicalExpertObjectId(idOrSlug: string | ObjectId): Promise<ObjectId> {
  if (!idOrSlug) {
    return new ObjectId(EXPERTS[0].id)
  }

  if (idOrSlug instanceof ObjectId) {
    return idOrSlug
  }

  const str = String(idOrSlug)

  // If already a valid 24-char hex string, test if it exists directly
  if (ObjectId.isValid(str)) {
    return new ObjectId(str)
  }

  try {
    const expertsCol = await getExpertsCollection()
    const expert = await expertsCol.findOne({
      $or: [{ slug: str }, { id: str }],
    })
    if (expert && expert._id) {
      return expert._id
    }
  } catch (err) {
    console.error('Error finding expert in DB by slug:', err)
  }

  const staticId = resolveExpertId(str)
  return new ObjectId(staticId)
}

export async function getCanonicalExpertId(idOrSlug: string | ObjectId): Promise<string> {
  const objId = await getCanonicalExpertObjectId(idOrSlug)
  return objId.toString()
}

/**
 * Get all experts from MongoDB
 */
export async function getExpertsList(): Promise<ExpertItem[]> {
  try {
    return await withRetry(async () => {
      const expertsCol = await getExpertsCollection()
      const docs = await expertsCol.find({}).toArray()

      if (docs.length > 0) {
        return docs.map((d) => ({
          ...d,
          _id: d._id.toString(),
          id: d._id.toString(),
        }))
      }

      // If empty in MongoDB, seed initial experts with defined ObjectIds
      const seeded: ExpertItem[] = []
      for (const exp of EXPERTS) {
        const objId = new ObjectId(exp.id)
        const doc: ExpertDoc = {
          _id: objId,
          id: exp.id,
          slug: exp.slug,
          name: exp.name,
          role: exp.role,
          location: exp.location,
          image: exp.image,
          rating: exp.rating,
          reviews: exp.reviews,
          price: exp.price,
          priceNumber: exp.priceNumber,
          tags: exp.tags,
          durationMinutes: exp.durationMinutes,
          about: exp.about,
          bio: exp.bio,
          createdAt: new Date(),
          updatedAt: new Date(),
        }
        await expertsCol.updateOne({ _id: objId }, { $set: doc }, { upsert: true }).catch(() => { })
        seeded.push({
          ...doc,
          _id: objId.toString(),
          id: objId.toString(),
        })
      }
      return seeded
    })
  } catch (err) {
    console.error('Error loading experts from MongoDB:', err)
    return EXPERTS.map((e) => ({ ...e, id: e.id, _id: e.id }))
  }
}

/**
 * Fetch a single expert by id or slug from MongoDB
 */
export async function getExpertFromDb(idOrSlug: string): Promise<ExpertItem | null> {
  try {
    const experts = await getExpertsList()
    const match = experts.find(
      (e) => e.id === idOrSlug || e._id === idOrSlug || e.slug === idOrSlug,
    )
    return match || null
  } catch {
    const match = EXPERTS.find(
      (e) => e.id === idOrSlug || e._id === idOrSlug || e.slug === idOrSlug,
    )
    return match ? { ...match, id: match.id, _id: match.id } : null
  }
}

/**
 * Fetch an expert's availability settings from MongoDB (by expertId as BSON ObjectId)
 */
export async function getExpertAvailabilitySettings(
  expertIdOrSlug: string,
): Promise<AvailabilitySettings> {
  const expertObjectId = await getCanonicalExpertObjectId(expertIdOrSlug)
  const expertIdStr = expertObjectId.toString()
  const key = getExpertSettingsKey(expertIdStr)

  try {
    return await withRetry(async () => {
      const settingsCol = await getSettingsCollection()
      const doc = await settingsCol.findOne({
        $or: [{ expertId: expertObjectId }, { key }],
      })

      if (doc?.value) {
        return {
          weeklySchedule: {
            ...DEFAULT_WEEKLY_SCHEDULE,
            ...doc.value.weeklySchedule,
          },
          slotIntervalMinutes: doc.value.slotIntervalMinutes || DEFAULT_SLOT_INTERVAL,
        }
      }

      // If not yet in MongoDB, fetch fallback and seed to DB with native ObjectId
      const fallback = loadExpertSettings(expertIdStr)
      await settingsCol
        .updateOne(
          { expertId: expertObjectId },
          {
            $set: {
              key,
              expertId: expertObjectId,
              value: fallback,
              updatedAt: new Date(),
            },
          },
          { upsert: true },
        )
        .catch(() => { })

      return fallback
    })
  } catch (err) {
    console.error('Error fetching expert availability settings from MongoDB:', err)
    return loadExpertSettings(expertIdStr)
  }
}

/**
 * Update an expert's availability settings in MongoDB (storing expertId as BSON ObjectId)
 */
export async function saveExpertAvailabilitySettings(
  expertIdOrSlug: string,
  settings: AvailabilitySettings,
): Promise<AvailabilitySettings> {
  const expertObjectId = await getCanonicalExpertObjectId(expertIdOrSlug)
  const expertIdStr = expertObjectId.toString()
  const key = getExpertSettingsKey(expertIdStr)
  const slotIntervalMinutes = Number(settings.slotIntervalMinutes) || DEFAULT_SLOT_INTERVAL

  try {
    await withRetry(async () => {
      const settingsCol = await getSettingsCollection()
      await settingsCol.updateOne(
        { expertId: expertObjectId },
        {
          $set: {
            key,
            expertId: expertObjectId,
            value: {
              weeklySchedule: settings.weeklySchedule,
              slotIntervalMinutes,
            },
            updatedAt: new Date(),
          },
        },
        { upsert: true },
      )
    })
  } catch (err) {
    console.error('Error saving expert settings to MongoDB:', err)
  }

  return {
    weeklySchedule: settings.weeklySchedule,
    slotIntervalMinutes,
  }
}

/**
 * Fetch an expert's date overrides from MongoDB (by expertId as BSON ObjectId)
 */
export async function getExpertDateOverrides(
  expertIdOrSlug: string,
): Promise<DateOverrideItem[]> {
  const expertObjectId = await getCanonicalExpertObjectId(expertIdOrSlug)
  const expertIdStr = expertObjectId.toString()

  try {
    return await withRetry(async () => {
      const overridesCol = await getDateOverridesCollection()
      const docs = await overridesCol
        .find({ expertId: expertObjectId })
        .sort({ date: 1 })
        .toArray()

      if (docs.length > 0) {
        return docs.map((d) => ({
          id: d._id ? d._id.toString() : d.id || '',
          _id: d._id ? d._id.toString() : '',
          expertId: d.expertId.toString(),
          expertSlug: d.expertSlug,
          date: d.date,
          type: d.type,
          startTime: d.startTime,
          endTime: d.endTime,
          breaks: d.breaks || [],
          reason: d.reason || '',
          createdAt: d.createdAt ? d.createdAt.toISOString() : undefined,
          updatedAt: d.updatedAt ? d.updatedAt.toISOString() : undefined,
        }))
      }

      // Seed initial defaults into MongoDB with native ObjectId if first run
      const fallbackOverrides = loadExpertOverrides(expertIdStr)
      if (fallbackOverrides.length > 0) {
        for (const ov of fallbackOverrides) {
          await overridesCol
            .updateOne(
              { expertId: expertObjectId, date: ov.date },
              {
                $set: {
                  expertId: expertObjectId,
                  expertSlug: ov.expertSlug,
                  date: ov.date,
                  type: ov.type,
                  startTime: ov.startTime || '09:00',
                  endTime: ov.endTime || '17:00',
                  breaks: ov.breaks || [],
                  reason: ov.reason || '',
                  updatedAt: new Date(),
                },
                $setOnInsert: { createdAt: new Date() },
              },
              { upsert: true },
            )
            .catch(() => { })
        }
      }

      return fallbackOverrides
    })
  } catch (err) {
    console.error('Error fetching date overrides from MongoDB:', err)
    return loadExpertOverrides(expertIdStr)
  }
}

/**
 * Add or update an expert's date override in MongoDB (storing expertId as BSON ObjectId)
 */
export async function saveExpertDateOverride(
  expertIdOrSlug: string,
  override: Partial<DateOverrideItem>,
): Promise<DateOverrideItem> {
  const expertObjectId = await getCanonicalExpertObjectId(expertIdOrSlug)

  const updateDoc = {
    expertId: expertObjectId,
    expertSlug: override.expertSlug,
    date: override.date || '',
    type: override.type || 'closed',
    startTime: override.startTime || '09:00',
    endTime: override.endTime || '17:00',
    breaks: Array.isArray(override.breaks) ? override.breaks : [],
    reason: (override.reason || '').trim(),
    updatedAt: new Date(),
  }

  try {
    return await withRetry(async () => {
      const overridesCol = await getDateOverridesCollection()

      if (override.id && ObjectId.isValid(override.id)) {
        const overrideObjId = new ObjectId(override.id)
        await overridesCol.updateOne(
          { _id: overrideObjId, expertId: expertObjectId },
          { $set: updateDoc },
        )
        return {
          id: override.id,
          _id: override.id,
          ...updateDoc,
          expertId: expertObjectId.toString(),
          createdAt: new Date().toISOString(),
          updatedAt: updateDoc.updatedAt.toISOString(),
        }
      }

      const res = await overridesCol.updateOne(
        { expertId: expertObjectId, date: override.date },
        {
          $set: updateDoc,
          $setOnInsert: { createdAt: new Date() },
        },
        { upsert: true },
      )

      const id = res.upsertedId ? res.upsertedId.toString() : override.id || `ov-${Date.now()}`
      return {
        id,
        _id: id,
        ...updateDoc,
        expertId: expertObjectId.toString(),
        createdAt: new Date().toISOString(),
        updatedAt: updateDoc.updatedAt.toISOString(),
      }
    })
  } catch (err) {
    console.error('Error saving date override to MongoDB:', err)
    const id = override.id || `ov-${Date.now()}`
    return {
      id,
      _id: id,
      ...updateDoc,
      expertId: expertObjectId.toString(),
      createdAt: new Date().toISOString(),
      updatedAt: updateDoc.updatedAt.toISOString(),
    }
  }
}

/**
 * Delete an expert's date override from MongoDB (by expertId as BSON ObjectId)
 */
export async function removeExpertDateOverride(
  expertIdOrSlug: string,
  idOrDate: string,
): Promise<boolean> {
  const expertObjectId = await getCanonicalExpertObjectId(expertIdOrSlug)

  try {
    return await withRetry(async () => {
      const overridesCol = await getDateOverridesCollection()
      if (ObjectId.isValid(idOrDate)) {
        const res = await overridesCol.deleteOne({
          _id: new ObjectId(idOrDate),
          expertId: expertObjectId,
        })
        if (res.deletedCount > 0) return true
      }

      const res = await overridesCol.deleteOne({
        expertId: expertObjectId,
        $or: [{ date: idOrDate }, { id: idOrDate }],
      })
      return res.deletedCount > 0
    })
  } catch (err) {
    console.error('Error deleting override from MongoDB:', err)
    return false
  }
}

/**
 * Compute the effective schedule for an expert on a specific date
 */
export async function getEffectiveDaySchedule(
  expertIdOrSlug: string,
  dateStr: string,
  settings?: AvailabilitySettings,
  preloadedOverrides?: DateOverrideItem[],
): Promise<EffectiveDayInfo> {
  const expertObjectId = await getCanonicalExpertObjectId(expertIdOrSlug)
  const expertIdStr = expertObjectId.toString()
  const [config, overrides] = await Promise.all([
    settings ? Promise.resolve(settings) : getExpertAvailabilitySettings(expertIdStr),
    preloadedOverrides ? Promise.resolve(preloadedOverrides) : getExpertDateOverrides(expertIdStr),
  ])
  const override = overrides.find((o) => o.date === dateStr)

  // 1. Date override takes priority
  if (override) {
    if (override.type === 'closed') {
      return {
        isOpen: false,
        startTime: '09:00',
        endTime: '17:00',
        breaks: [],
        reason: override.reason || 'Day off / Exception',
      }
    }

    if (override.type === 'open' || override.type === 'custom') {
      return {
        isOpen: true,
        startTime: override.startTime || '09:00',
        endTime: override.endTime || '17:00',
        breaks: override.breaks || [],
        reason: override.reason,
      }
    }
  }

  // 2. Fallback to weekly schedule
  const dateObj = new Date(`${dateStr}T00:00:00`)
  const dayOfWeek = dateObj.getDay()
  const dayTemplate = config.weeklySchedule[dayOfWeek] || DEFAULT_WEEKLY_SCHEDULE[dayOfWeek]

  if (!dayTemplate || !dayTemplate.enabled) {
    return {
      isOpen: false,
      startTime: '09:00',
      endTime: '17:00',
      breaks: [],
      reason: dayOfWeek === 5 ? 'Friday Weekend' : 'Day Off',
    }
  }

  return {
    isOpen: true,
    startTime: dayTemplate.startTime || '09:00',
    endTime: dayTemplate.endTime || '17:00',
    breaks: dayTemplate.breaks || [],
  }
}

/**
 * Fetch active bookings from MongoDB (by expertId as BSON ObjectId)
 * Including 'awaiting_verification' and 'awaiting_payment' so uploaded receipts block the slot!
 */
export async function loadExpertBookings(
  expertIdOrSlug: string | ObjectId,
  dateStr?: string,
): Promise<BookingDoc[]> {
  const expertObjectId = await getCanonicalExpertObjectId(expertIdOrSlug)

  try {
    return await withRetry(async () => {
      const bookingsCol = await getBookingsCollection()
      const thirtyMinsAgo = new Date(Date.now() - 30 * 60 * 1000)

      const query: any = {
        expertId: expertObjectId,
        status: { $in: ['pending', 'awaiting_payment', 'awaiting_verification', 'confirmed'] },
        // If an unpaid card checkout has been lingering for >30m, ignore it so the slot is available
        $nor: [
          {
            paymentMethod: 'kashier',
            status: 'awaiting_payment',
            createdAt: { $lt: thirtyMinsAgo },
          },
        ],
      }
      if (dateStr) {
        query.date = dateStr
      }
      return await bookingsCol.find(query).toArray()
    })
  } catch (err) {
    console.error('Error fetching bookings from MongoDB:', err)
    return []
  }
}

/**
 * Create a new booking in MongoDB (storing expertId as BSON ObjectId)
 */
export async function createExpertBooking(
  booking: Omit<BookingDoc, '_id' | 'createdAt' | 'expertId'> & {
    expertId: string | ObjectId
  },
): Promise<BookingDoc> {
  const expertObjectId = toObjectId(booking.expertId)

  const doc: BookingDoc = {
    ...booking,
    expertId: expertObjectId,
    createdAt: new Date(),
  }

  try {
    await withRetry(async () => {
      const bookingsCol = await getBookingsCollection()
      const res = await bookingsCol.insertOne(doc)
      doc._id = res.insertedId
      doc.id = res.insertedId.toString()
    })
  } catch (err) {
    console.error('Error creating booking in MongoDB:', err)
  }

  return doc
}

/**
 * Generate available time slots for an expert on a specific date
 */
export async function getExpertSlotsForDate(
  expertIdOrSlug: string,
  dateStr: string,
  consultationDurationMinutes: number = 30,
  breakAfterMinutes: number = 0,
  minNoticeHours: number = 0,
  preloaded?: {
    settings?: AvailabilitySettings
    overrides?: DateOverrideItem[]
  },
): Promise<TimeSlot[]> {
  const expertObjectId = await getCanonicalExpertObjectId(expertIdOrSlug)
  const expertIdStr = expertObjectId.toString()

  // Fetch settings, overrides, and day's bookings in a single parallel batch
  const [settings, overrides, bookings] = await Promise.all([
    preloaded?.settings ? Promise.resolve(preloaded.settings) : getExpertAvailabilitySettings(expertIdStr),
    preloaded?.overrides ? Promise.resolve(preloaded.overrides) : getExpertDateOverrides(expertIdStr),
    loadExpertBookings(expertObjectId, dateStr),
  ])

  const dayInfo = await getEffectiveDaySchedule(expertIdStr, dateStr, settings, overrides)

  if (!dayInfo.isOpen) {
    return []
  }

  const startMins = timeToMinutes(dayInfo.startTime)
  const endMins = timeToMinutes(dayInfo.endTime)
  const interval = settings.slotIntervalMinutes || DEFAULT_SLOT_INTERVAL
  const duration = consultationDurationMinutes > 0 ? consultationDurationMinutes : interval
  const reqBuffer = Math.max(0, Number(breakAfterMinutes) || 0)

  interface BusyInterval {
    start: number
    end: number
  }

  const busyIntervals: BusyInterval[] = []

  // Add breaks as busy intervals
  for (const b of dayInfo.breaks) {
    const bStart = timeToMinutes(b.start)
    const bEnd = timeToMinutes(b.end)
    if (bEnd > bStart) {
      busyIntervals.push({ start: bStart, end: bEnd })
    }
  }

  // Add existing active bookings from MongoDB (including awaiting_verification)
  for (const b of bookings) {
    const bStart = timeToMinutes(b.time)
    // Legacy bookings or bookings with buffer
    const bEnd = bStart + (b.durationMinutes || 30)
    busyIntervals.push({ start: bStart, end: bEnd })
  }

  // Check past hours and minimum booking notice requirement (using Africa/Cairo consistently)
  const now = new Date()
  const minNotice = Math.max(0, Number(minNoticeHours) || 0)
  const minBookingCutoff = minNotice > 0
    ? new Date(now.getTime() + minNotice * 60 * 60 * 1000)
    : now

  // Fast-path: if the entire date is >= 2 days past the cutoff, skip per-slot timezone formatting
  const cutoffSafeISO = toISODate(new Date(minBookingCutoff.getTime() + 48 * 60 * 60 * 1000))
  const isDefinitelyFutureDate = dateStr >= cutoffSafeISO

  const slots: TimeSlot[] = []

  for (let t = startMins; t + duration <= endMins; t += interval) {
    const slotStart = t
    const slotEndWithBuffer = t + duration + reqBuffer
    const timeLabel = minutesToTime(slotStart)

    if (!isDefinitelyFutureDate) {
      // Past / minimum notice cutoff check in Africa/Cairo
      const slotDateTime = computeSessionBounds(dateStr, timeLabel, duration, 'Africa/Cairo').sessionStartAt
      if (slotDateTime.getTime() <= now.getTime() || (minNotice > 0 && slotDateTime.getTime() < minBookingCutoff.getTime())) {
        slots.push({ time: timeLabel, available: false })
        continue
      }
    }

    // Check collision with busy intervals (appointments or breaks)
    // The core duration must not collide with breaks or existing bookings;
    // Furthermore, the core duration + buffer must not overlap subsequent bookings.
    const hasCollision = busyIntervals.some(
      (busy) => Math.max(slotStart, busy.start) < Math.min(slotEndWithBuffer, busy.end),
    )

    slots.push({
      time: timeLabel,
      available: !hasCollision,
    })
  }

  return slots
}

/**
 * Internal helper computing upcoming days from already-loaded settings & overrides.
 * Skips expensive timezone formatting for dates strictly beyond cutoff + 48h.
 */
function computeUpcomingDaysFromData(
  settings: AvailabilitySettings,
  overrides: DateOverrideItem[],
  count: number,
  consultationDurationMinutes: number,
  minNoticeHours: number,
): DayAvailability[] {
  const days: DayAvailability[] = []
  const start = new Date()
  start.setHours(0, 0, 0, 0)

  const now = new Date()
  const reqDuration = Math.max(1, Number(consultationDurationMinutes) || 30)
  const minNotice = Math.max(0, Number(minNoticeHours) || 0)
  const minBookingCutoff = minNotice > 0
    ? new Date(now.getTime() + minNotice * 60 * 60 * 1000)
    : now
  const cutoffSafeISO = toISODate(new Date(minBookingCutoff.getTime() + 48 * 60 * 60 * 1000))

  const overridesMap: Record<string, DateOverrideItem> = {}
  for (const ov of overrides) {
    overridesMap[ov.date] = ov
  }

  for (let offset = 0; offset < count; offset++) {
    const d = new Date(start)
    d.setDate(start.getDate() + offset)
    const dateStr = toISODate(d)
    const override = overridesMap[dateStr]

    if (override) {
      if (override.type === 'closed') {
        days.push({
          date: dateStr,
          hasSlots: false,
          reason: override.reason || 'Day Off / Exception',
        })
        continue
      }
      const startMins = timeToMinutes(override.startTime || '09:00')
      const endMins = timeToMinutes(override.endTime || '17:00')
      const latestStartMins = endMins - reqDuration
      if (latestStartMins < startMins) {
        days.push({
          date: dateStr,
          hasSlots: false,
          reason: 'Insufficient time window',
        })
        continue
      }
      if (dateStr < cutoffSafeISO) {
        const latestSlotStartDateTime = computeSessionBounds(
          dateStr,
          minutesToTime(latestStartMins),
          reqDuration,
          'Africa/Cairo',
        ).sessionStartAt
        if (latestSlotStartDateTime.getTime() <= now.getTime() || (minNotice > 0 && latestSlotStartDateTime.getTime() < minBookingCutoff.getTime())) {
          days.push({
            date: dateStr,
            hasSlots: false,
            reason: minNotice > 0 ? 'Requires advance notice' : 'Passed',
          })
          continue
        }
      }
      days.push({ date: dateStr, hasSlots: true })
      continue
    }

    const dayOfWeek = d.getDay()
    const dayTemplate = settings.weeklySchedule[dayOfWeek] || DEFAULT_WEEKLY_SCHEDULE[dayOfWeek]

    if (!dayTemplate || !dayTemplate.enabled) {
      days.push({
        date: dateStr,
        hasSlots: false,
        reason: dayOfWeek === 5 ? 'Friday Weekend' : 'Day Off',
      })
    } else {
      const startMins = timeToMinutes(dayTemplate.startTime || '09:00')
      const endMins = timeToMinutes(dayTemplate.endTime || '17:00')
      const latestStartMins = endMins - reqDuration
      if (latestStartMins < startMins) {
        days.push({
          date: dateStr,
          hasSlots: false,
          reason: 'Insufficient time window',
        })
        continue
      }
      if (dateStr < cutoffSafeISO) {
        const latestSlotStartDateTime = computeSessionBounds(
          dateStr,
          minutesToTime(latestStartMins),
          reqDuration,
          'Africa/Cairo',
        ).sessionStartAt
        if (latestSlotStartDateTime.getTime() <= now.getTime() || (minNotice > 0 && latestSlotStartDateTime.getTime() < minBookingCutoff.getTime())) {
          days.push({
            date: dateStr,
            hasSlots: false,
            reason: minNotice > 0 ? 'Requires advance notice' : 'Passed',
          })
          continue
        }
      }
      days.push({ date: dateStr, hasSlots: true })
    }
  }

  return days
}

/**
 * Returns upcoming selectable days for this specific expert
 */
export async function getExpertUpcomingDays(
  expertIdOrSlug: string,
  count = 90,
  consultationDurationMinutes = 30,
  minNoticeHours = 0,
): Promise<DayAvailability[]> {
  const expertObjectId = await getCanonicalExpertObjectId(expertIdOrSlug)
  const expertIdStr = expertObjectId.toString()
  const [settings, overrides] = await Promise.all([
    getExpertAvailabilitySettings(expertIdStr),
    getExpertDateOverrides(expertIdStr),
  ])
  return computeUpcomingDaysFromData(settings, overrides, count, consultationDurationMinutes, minNoticeHours)
}

/**
 * Single-request combined helper: fetches upcoming days AND the time slots for
 * the first available day without re-querying settings or overrides.
 */
export async function getExpertUpcomingDaysWithFirstSlots(
  expertIdOrSlug: string,
  count = 90,
  consultationDurationMinutes = 30,
  breakAfterMinutes = 0,
  minNoticeHours = 0,
): Promise<{
  days: DayAvailability[]
  firstDate: string | null
  firstSlots: TimeSlot[]
}> {
  const expertObjectId = await getCanonicalExpertObjectId(expertIdOrSlug)
  const expertIdStr = expertObjectId.toString()
  const [settings, overrides] = await Promise.all([
    getExpertAvailabilitySettings(expertIdStr),
    getExpertDateOverrides(expertIdStr),
  ])

  const days = computeUpcomingDaysFromData(
    settings,
    overrides,
    count,
    consultationDurationMinutes,
    minNoticeHours,
  )
  const firstOpen = days.find((d) => d.hasSlots)
  if (!firstOpen) {
    return { days, firstDate: null, firstSlots: [] }
  }

  const firstSlots = await getExpertSlotsForDate(
    expertIdStr,
    firstOpen.date,
    consultationDurationMinutes,
    breakAfterMinutes,
    minNoticeHours,
    { settings, overrides },
  )

  return { days, firstDate: firstOpen.date, firstSlots }
}
