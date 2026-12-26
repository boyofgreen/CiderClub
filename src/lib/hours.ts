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

/** A short message shown with the hours, from one date through another. */
export interface Notice {
  title?: string
  body: string
  starts_on: string
  ends_on: string
}

export interface SiteHours {
  weekly: Record<Day, DayHours>
  /** One-off dates that replace the weekly hours, soonest first */
  special: SpecialDate[]
  notice?: Notice | null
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
const MAX_NOTICE_TITLE = 80
const MAX_NOTICE_BODY = 240
/** How far ahead the website shows special dates */
const SHOW_DAYS_AHEAD = 14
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

/** Trims text and checks its length. Undefined when there is none. */
export function readText(value: unknown, label: string, max: number): string | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'string') throw new HoursError(`${label} must be text.`)
  const text = value.replace(/\s+/g, ' ').trim()
  if (text.length > max) throw new HoursError(`${label} can be at most ${max} characters.`)
  return text || undefined
}

function rejectUnknown(value: Record<string, unknown>, allowed: string[], label: string) {
  const extra = Object.keys(value).find((k) => !allowed.includes(k))
  if (extra) throw new HoursError(`${label}: unknown field "${extra}". Use ${allowed.join(', ')}.`)
}

function readNotice(value: unknown, today: string): Notice | null {
  if (value === null) return null
  if (!isObject(value)) {
    throw new HoursError('"notice" must be an object like {"title": "Holiday hours", "body": "…", "ends_on": "2027-01-01"}, or null to remove it.')
  }
  rejectUnknown(value, ['title', 'body', 'starts_on', 'ends_on'], 'notice')
  const title = readText(value.title, 'The notice title', MAX_NOTICE_TITLE)
  const body = readText(value.body, 'The notice body', MAX_NOTICE_BODY)
  if (!body) throw new HoursError('The notice needs a body.')
  const { starts_on = today, ends_on } = value
  for (const [key, date] of [['starts_on', starts_on], ['ends_on', ends_on]]) {
    if (typeof date !== 'string' || !isRealDate(date)) throw new HoursError(`The notice needs "${key}" as YYYY-MM-DD.`)
  }
  const starts = starts_on as string
  const ends = ends_on as string
  if (ends < starts) throw new HoursError('The notice ends before it starts.')
  if (ends < today) throw new HoursError(`The notice ends in the past. Today is ${today}.`)
  return { ...(title ? { title } : {}), body, starts_on: starts, ends_on: ends }
}

/**
 * Applies a change to the current hours and returns the result. Only what is
 * named changes; one mistake rejects the whole change.
 */
export function applyHoursChange(current: SiteHours, change: unknown, today: string): SiteHours {
  if (!isObject(change)) throw new HoursError('Send a JSON object with "weekly", "special" or "notice".')
  rejectUnknown(change, ['weekly', 'special', 'notice'], 'The change')

  const { weekly, special, notice } = change
  if (weekly !== undefined && !isObject(weekly)) {
    throw new HoursError('"weekly" must be an object like {"friday": "4PM - 9PM"}.')
  }
  if (special !== undefined && !isObject(special)) {
    throw new HoursError('"special" must be an object like {"2026-12-31": {"hours": "2PM - 10PM"}}.')
  }
  if (!Object.keys(weekly ?? {}).length && !Object.keys(special ?? {}).length && notice === undefined) {
    throw new HoursError('Nothing to change. Send "weekly", "special" or "notice".')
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
    // "day" is only accepted because replies include it
    rejectUnknown(value, ['hours', 'note', 'day'], date)
    const text = readText(value.note, `${date}: the note`, MAX_NOTE_LENGTH)
    dates.set(date, { date, hours: parseHours(value.hours, date), ...(text ? { note: text } : {}) })
  }
  if (dates.size > MAX_SPECIAL_DATES) {
    throw new HoursError(`At most ${MAX_SPECIAL_DATES} special dates can be saved at once.`)
  }

  return {
    weekly: nextWeekly,
    special: Array.from(dates.values()).sort((a, b) => a.date.localeCompare(b.date)),
    notice: notice === undefined ? unexpiredNotice(current, today) : readNotice(notice, today),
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

export function unexpiredNotice(hours: SiteHours, today: string): Notice | null {
  return hours.notice && hours.notice.ends_on >= today ? hours.notice : null
}

/** The notice, on the dates it should be shown. */
export function activeNotice(hours: SiteHours, today: string): Notice | null {
  const notice = unexpiredNotice(hours, today)
  return notice && notice.starts_on <= today ? notice : null
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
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

/** Rows for special dates in the next two weeks. Days in a row that match share one line. */
export function specialRows(hours: SiteHours, today: string): HoursRow[] {
  const until = addDays(today, SHOW_DAYS_AHEAD)
  const groups: SpecialDate[][] = []
  for (const s of upcomingSpecials(hours, today).filter((d) => d.date <= until)) {
    const group = groups[groups.length - 1]
    const last = group?.[group.length - 1]
    if (last && addDays(last.date, 1) === s.date && formatHours(last.hours) === formatHours(s.hours) && last.note === s.note) {
      group.push(s)
    } else {
      groups.push([s])
    }
  }
  return groups.map((group) => {
    const [first] = group
    const last = group[group.length - 1]
    const dates = first === last ? formatDate(first.date) : `${formatDate(first.date)} – ${formatDate(last.date)}`
    return {
      label: first.note ? `${dates} · ${first.note}` : dates,
      hours: formatHours(first.hours),
      closed: !first.hours,
    }
  })
}

/** What differs between two versions, in plain words. Empty when nothing does. */
export function describeChanges(before: SiteHours, after: SiteHours, today: string): string[] {
  const changes: string[] = []
  const compare = (label: string, from: string, to: string) => {
    if (from !== to) changes.push(`${label}: ${from} → ${to}`)
  }
  for (const d of DAYS) compare(`Every ${titleCase(d)}`, formatHours(before.weekly[d]), formatHours(after.weekly[d]))

  const byDate = (h: SiteHours) =>
    new Map(upcomingSpecials(h, today).map((s) => [s.date, formatHours(s.hours) + (s.note ? ` (${s.note})` : '')]))
  const from = byDate(before)
  const to = byDate(after)
  for (const date of Array.from(new Set([...Array.from(from.keys()), ...Array.from(to.keys())])).sort()) {
    compare(formatDate(date), from.get(date) ?? 'regular hours', to.get(date) ?? 'regular hours')
  }

  const words = (n: Notice | null) =>
    n ? `"${n.title ? `${n.title}: ` : ''}${n.body}" from ${n.starts_on} through ${n.ends_on}` : 'none'
  compare('Notice', words(unexpiredNotice(before, today)), words(unexpiredNotice(after, today)))
  return changes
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
