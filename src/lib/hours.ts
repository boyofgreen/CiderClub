// Tasting room hours: reading, checking and wording them. No database access here;
// src/services/siteHours.ts loads and saves them.

export const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const
export type Day = (typeof DAYS)[number]

/** 24-hour "HH:MM" times. A closing time before the opening time is past midnight. */
export interface OpenHours {
  open: string
  close: string
}

/** null means closed. */
export type DayHours = OpenHours | null

export interface SpecialDate {
  /** YYYY-MM-DD */
  date: string
  hours: DayHours
  /** Shown beside the date, like "New Year's Eve" */
  note?: string
}

export interface SiteHours {
  weekly: Record<Day, DayHours>
  /** One-off dates that replace the weekly hours, soonest first */
  special: SpecialDate[]
}

/** Used until hours are saved for the first time. */
export const DEFAULT_HOURS: SiteHours = {
  weekly: {
    sunday: null,
    monday: null,
    tuesday: null,
    wednesday: { open: '16:00', close: '20:00' },
    thursday: { open: '16:00', close: '20:00' },
    friday: { open: '16:00', close: '21:00' },
    saturday: { open: '14:00', close: '21:00' },
  },
  special: [],
}

const MAX_SPECIAL_DATES = 30
const MAX_NOTE_LENGTH = 60
/** Closing times up to this are taken as past midnight; later ones are a mix-up. */
const LATEST_PAST_MIDNIGHT = '04:00'
const HOURS_HELP = 'Use hours like "4PM - 8PM" (always include AM or PM), "16:00 - 20:00", or "closed".'

/** A request that can't be applied. The message is written for whoever sent it. */
export class HoursError extends Error {}

// ─── Reading what was sent ────────────────────────────────────────────────────

/** "4PM", "4:30 pm" or "16:30" → "16:30". Null when it isn't clearly a time. */
function parseTime(text: string): string | null {
  const twelve = /^(\d{1,2})(?::([0-5]\d))?\s*(am|pm)$/i.exec(text)
  if (twelve) {
    const hour = Number(twelve[1])
    if (hour < 1 || hour > 12) return null
    const h = (hour % 12) + (twelve[3].toLowerCase() === 'pm' ? 12 : 0)
    return `${String(h).padStart(2, '0')}:${twelve[2] ?? '00'}`
  }
  const full = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(text)
  return full ? `${full[1].padStart(2, '0')}:${full[2]}` : null
}

/** "4PM - 8PM" or "closed" → stored hours. Throws HoursError for anything else. */
export function parseHours(value: unknown, label: string): DayHours {
  if (typeof value !== 'string') throw new HoursError(`${label}: hours must be text. ${HOURS_HELP}`)
  const text = value.trim()
  if (/^closed$/i.test(text)) return null
  const parts = text.split(/\s*(?:[-–—]|\bto\b)\s*/i)
  const open = parts.length === 2 ? parseTime(parts[0]) : null
  const close = parts.length === 2 ? parseTime(parts[1]) : null
  if (!open || !close) throw new HoursError(`${label}: could not read "${text.slice(0, 40)}". ${HOURS_HELP}`)
  if (close === open || (close < open && close > LATEST_PAST_MIDNIGHT)) {
    throw new HoursError(`${label}: the closing time must be after the opening time.`)
  }
  return { open, close }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isRealDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false
  const d = new Date(`${date}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === date
}

/**
 * Applies a change to the current hours and returns the result. Only what is
 * named changes; one mistake rejects the whole change.
 */
export function applyHoursChange(current: SiteHours, change: unknown, today: string): SiteHours {
  if (!isObject(change)) throw new HoursError('Send a JSON object with "weekly", "special" or both.')
  const unknownKey = Object.keys(change).find((k) => k !== 'weekly' && k !== 'special')
  if (unknownKey) throw new HoursError(`Unknown field "${unknownKey}". Only "weekly" and "special" can be changed.`)

  const { weekly, special } = change
  if (weekly !== undefined && !isObject(weekly)) {
    throw new HoursError('"weekly" must be an object like {"friday": "4PM - 9PM"}.')
  }
  if (special !== undefined && !isObject(special)) {
    throw new HoursError('"special" must be an object like {"2026-12-31": {"hours": "2PM - 10PM"}}.')
  }
  if (!Object.keys(weekly ?? {}).length && !Object.keys(special ?? {}).length) {
    throw new HoursError('Nothing to change. Send "weekly", "special" or both.')
  }

  const nextWeekly = { ...current.weekly }
  for (const [key, value] of Object.entries(weekly ?? {})) {
    const day = DAYS.find((d) => d === key.toLowerCase())
    if (!day) throw new HoursError(`"${key}" is not a day. Use full names, sunday to saturday.`)
    nextWeekly[day] = parseHours(value, day)
  }

  const dates = new Map(upcomingSpecials(current, today).map((s) => [s.date, s]))
  for (const [date, value] of Object.entries(special ?? {})) {
    if (!isRealDate(date)) throw new HoursError(`"${date}" is not a date. Use YYYY-MM-DD, like 2026-12-31.`)
    if (value === null) {
      dates.delete(date)
      continue
    }
    if (date < today) throw new HoursError(`${date} is in the past. Today is ${today}.`)
    if (!isObject(value)) {
      throw new HoursError(`${date}: send {"hours": "2PM - 10PM", "note": "optional"}, or null to remove it.`)
    }
    const { note } = value
    if (note !== undefined && note !== null && typeof note !== 'string') {
      throw new HoursError(`${date}: the note must be text.`)
    }
    const text = note?.replace(/\s+/g, ' ').trim()
    if (text && text.length > MAX_NOTE_LENGTH) {
      throw new HoursError(`${date}: keep the note to ${MAX_NOTE_LENGTH} characters.`)
    }
    dates.set(date, { date, hours: parseHours(value.hours, date), ...(text ? { note: text } : {}) })
  }
  if (dates.size > MAX_SPECIAL_DATES) {
    throw new HoursError(`At most ${MAX_SPECIAL_DATES} special dates can be saved at once.`)
  }

  return {
    weekly: nextWeekly,
    special: Array.from(dates.values()).sort((a, b) => a.date.localeCompare(b.date)),
  }
}

// ─── Wording ──────────────────────────────────────────────────────────────────

/** Today at the cider house, as YYYY-MM-DD. */
export function todayInTexas(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now)
}

export function upcomingSpecials(hours: SiteHours, today: string): SpecialDate[] {
  return hours.special.filter((s) => s.date >= today)
}

function formatTime(time: string): string {
  const [h, m] = time.split(':')
  const hour = Number(h)
  return `${hour % 12 || 12}${m === '00' ? '' : `:${m}`}${hour < 12 ? 'AM' : 'PM'}`
}

export function formatHours(hours: DayHours): string {
  return hours ? `${formatTime(hours.open)} – ${formatTime(hours.close)}` : 'Closed'
}

function titleCase(day: Day): string {
  return day[0].toUpperCase() + day.slice(1)
}

/** "2026-12-31" → "Thursday, December 31" */
export function formatDate(date: string): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric',
  }).format(new Date(`${date}T00:00:00Z`))
}

export interface HoursRow {
  label: string
  hours: string
  closed: boolean
}

/** Rows for the weekly table. Closed days in a row share one line. */
export function weeklyRows({ weekly }: SiteHours): HoursRow[] {
  const rows: HoursRow[] = []
  for (let i = 0; i < DAYS.length; i++) {
    const start = i
    if (!weekly[DAYS[i]]) while (i + 1 < DAYS.length && !weekly[DAYS[i + 1]]) i++
    const first = titleCase(DAYS[start])
    rows.push({
      label: i > start ? `${first} – ${titleCase(DAYS[i])}` : first,
      hours: formatHours(weekly[DAYS[start]]),
      closed: !weekly[DAYS[start]],
    })
  }
  return rows
}

/** Rows for special dates that haven't passed. */
export function specialRows(hours: SiteHours, today: string): HoursRow[] {
  return upcomingSpecials(hours, today).map((s) => ({
    label: s.note ? `${formatDate(s.date)} · ${s.note}` : formatDate(s.date),
    hours: formatHours(s.hours),
    closed: !s.hours,
  }))
}

/** "Wednesday through Saturday", for use in sentences. Null when closed all week. */
export function openDaysPhrase({ weekly }: SiteHours): string | null {
  const open = DAYS.filter((d) => weekly[d])
  if (open.length === 0) return null
  if (open.length === DAYS.length) return 'every day'
  // A run of open days starts after a closed one, and may wrap past Saturday
  const starts = open.filter((d) => !weekly[DAYS[(DAYS.indexOf(d) + 6) % 7]])
  if (starts.length === 1 && open.length > 2) {
    const first = DAYS.indexOf(starts[0])
    return `${titleCase(starts[0])} through ${titleCase(DAYS[(first + open.length - 1) % 7])}`
  }
  const names = open.map(titleCase)
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}
