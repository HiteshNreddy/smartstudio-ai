export const DEFAULT_STUDIO_TIMEZONE = 'Asia/Kolkata'
export const DEFAULT_OPENING_HOUR = 8
export const DEFAULT_CLOSING_HOUR = 23

function getZonedDateTimeParts(date: Date, timeZone: string) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })
  const parts = formatter.formatToParts(date)
  const map: Record<string, number> = {}
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = parseInt(part.value, 10)
    }
  }
  const hour = map.hour === 24 ? 0 : map.hour
  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour,
    minute: map.minute,
    second: map.second,
  }
}

/**
 * Converts a studio-local date (`YYYY-MM-DD`) and time (`HH:mm`) into an exact UTC ISO string
 * using the studio's IANA timezone (defaults to `Asia/Kolkata`), independent of host OS TZ.
 */
export function parseStudioDateTimeToUtcIso(
  dateStr: string,
  timeStr: string,
  timeZone: string = DEFAULT_STUDIO_TIMEZONE
): string | null {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr?.trim() || '')
  const timeMatch = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(timeStr?.trim() || '')
  if (!dateMatch || !timeMatch) return null

  const year = parseInt(dateMatch[1], 10)
  const month = parseInt(dateMatch[2], 10)
  const day = parseInt(dateMatch[3], 10)
  const hour = parseInt(timeMatch[1], 10)
  const minute = parseInt(timeMatch[2], 10)
  const second = timeMatch[3] ? parseInt(timeMatch[3], 10) : 0

  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) {
    return null
  }

  // Validate calendar day (e.g. reject Feb 30)
  const checkCal = new Date(Date.UTC(year, month - 1, day, hour, minute, second))
  if (
    checkCal.getUTCFullYear() !== year ||
    checkCal.getUTCMonth() !== month - 1 ||
    checkCal.getUTCDate() !== day
  ) {
    return null
  }

  // Iterative fixed-point adjustment independent of host TZ
  const targetUtcMs = Date.UTC(year, month - 1, day, hour, minute, second)
  let guessMs = targetUtcMs
  for (let i = 0; i < 3; i++) {
    const zoned = getZonedDateTimeParts(new Date(guessMs), timeZone)
    const zonedAsUtcMs = Date.UTC(
      zoned.year,
      zoned.month - 1,
      zoned.day,
      zoned.hour,
      zoned.minute,
      zoned.second
    )
    const diff = targetUtcMs - zonedAsUtcMs
    if (diff === 0) break
    guessMs += diff
  }

  return new Date(guessMs).toISOString()
}

/**
 * Formats a UTC ISO timestamp into studio-local `YYYY-MM-DD` and `HH:mm`.
 */
export function formatUtcIsoInStudioZone(
  isoStr: string,
  timeZone: string = DEFAULT_STUDIO_TIMEZONE
): { date: string; time: string } {
  const d = new Date(isoStr)
  if (isNaN(d.getTime())) return { date: '', time: '' }
  const p = getZonedDateTimeParts(d, timeZone)
  const pad = (n: number) => String(n).padStart(2, '0')
  return {
    date: `${p.year}-${pad(p.month)}-${pad(p.day)}`,
    time: `${pad(p.hour)}:${pad(p.minute)}`,
  }
}

export interface BookingWindowValidationInput {
  date: string
  startTime: string
  durationHours: number
  timeZone?: string
  openingHour?: number
  closingHour?: number
  nowMs?: number
  allowPast?: boolean
}

export type BookingWindowValidationResult =
  | { valid: true; startIso: string; endIso: string }
  | { valid: false; error: string }

export function validateBookingWindow(
  input: BookingWindowValidationInput
): BookingWindowValidationResult {
  const tz = input.timeZone || DEFAULT_STUDIO_TIMEZONE
  const openingHour = input.openingHour ?? DEFAULT_OPENING_HOUR
  const closingHour = input.closingHour ?? DEFAULT_CLOSING_HOUR
  const nowMs = input.nowMs ?? Date.now()

  if (!Number.isFinite(input.durationHours) || input.durationHours < 0.5 || input.durationHours > 16) {
    return { valid: false, error: 'Duration must be between 0.5 and 16 hours.' }
  }

  const startIso = parseStudioDateTimeToUtcIso(input.date, input.startTime, tz)
  if (!startIso) {
    return { valid: false, error: 'Invalid session date or start time.' }
  }

  const startMs = new Date(startIso).getTime()
  const endMs = startMs + input.durationHours * 60 * 60 * 1000
  const endIso = new Date(endMs).toISOString()

  if (!input.allowPast && startMs <= nowMs) {
    return { valid: false, error: 'Session start time must be in the future.' }
  }

  const startLocal = getZonedDateTimeParts(new Date(startMs), tz)
  const endLocal = getZonedDateTimeParts(new Date(endMs), tz)

  if (startLocal.hour < openingHour) {
    return {
      valid: false,
      error: `Studio opens at ${String(openingHour).padStart(2, '0')}:00 (${tz}).`,
    }
  }

  const sameStudioDay =
    endLocal.year === startLocal.year &&
    endLocal.month === startLocal.month &&
    endLocal.day === startLocal.day

  const endMinutesOfDay =
    sameStudioDay
      ? endLocal.hour * 60 + endLocal.minute
      : endLocal.hour === 0 && endLocal.minute === 0 && closingHour === 24
      ? 24 * 60
      : 25 * 60

  if (endMinutesOfDay > closingHour * 60) {
    return {
      valid: false,
      error: `Session must finish by studio closing time (${String(closingHour).padStart(2, '0')}:00 ${tz}).`,
    }
  }

  return { valid: true, startIso, endIso }
}

export interface RoomSlotSummary {
  id: string
  startTime: string
  endTime: string
  status: string
  label: string
}

export function getBusyRoomSlotsForDate(
  bookings: Array<{
    id: string
    room_id: string
    start_time: string
    end_time: string
    status: string
  }>,
  roomId: string,
  dateStr: string,
  timeZone: string = DEFAULT_STUDIO_TIMEZONE,
  excludeBookingId?: string
): RoomSlotSummary[] {
  if (!roomId || !dateStr) return []
  return bookings
    .filter((b) => {
      if (b.room_id !== roomId) return false
      if (b.status === 'cancelled') return false
      if (excludeBookingId && b.id === excludeBookingId) return false
      const local = formatUtcIsoInStudioZone(b.start_time, timeZone)
      return local.date === dateStr
    })
    .sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime())
    .map((b) => {
      const s = formatUtcIsoInStudioZone(b.start_time, timeZone)
      const e = formatUtcIsoInStudioZone(b.end_time, timeZone)
      return {
        id: b.id,
        startTime: s.time,
        endTime: e.time,
        status: b.status,
        label: `${s.time} – ${e.time}`,
      }
    })
}
