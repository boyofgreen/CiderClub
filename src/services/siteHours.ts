import { createHash, randomBytes, timingSafeEqual } from 'crypto'
import { unstable_noStore as noStore } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { SETTING_KEYS, getSetting, setSetting } from '@/lib/settings'
import {
  DAYS, DEFAULT_HOURS, applyHoursChange, formatDate, formatHours, todayInTexas, upcomingSpecials, type SiteHours,
} from '@/lib/hours'

let lastRead: SiteHours | null = null

async function readHours(): Promise<SiteHours> {
  const raw = await getSetting(SETTING_KEYS.SITE_HOURS)
  return raw ? (JSON.parse(raw) as SiteHours) : DEFAULT_HOURS
}

/**
 * Hours for the public pages. Never cached, so a change shows on the next page
 * load. If the database can't be reached the page still loads, with the last
 * hours read.
 */
export async function getSiteHours(): Promise<SiteHours> {
  noStore()
  try {
    lastRead = await readHours()
    return lastRead
  } catch (error) {
    console.error('[site-hours] Could not load hours:', error)
    return lastRead ?? DEFAULT_HOURS
  }
}

/** The current hours in the same shape a change is sent in. */
export function describeHours(hours: SiteHours) {
  return {
    weekly: Object.fromEntries(DAYS.map((d) => [d, formatHours(hours.weekly[d])])),
    special: Object.fromEntries(
      upcomingSpecials(hours, todayInTexas()).map((s) => [
        s.date,
        { day: formatDate(s.date), hours: formatHours(s.hours), ...(s.note ? { note: s.note } : {}) },
      ]),
    ),
  }
}

export async function currentHours() {
  return describeHours(await readHours())
}

export async function changeSiteHours(change: unknown) {
  const before = await readHours()
  const after = applyHoursChange(before, change, todayInTexas())
  await setSetting(SETTING_KEYS.SITE_HOURS, JSON.stringify(after))
  const result = { hours: describeHours(after), previous: describeHours(before) }
  console.log('[site-hours] Changed by assistant:', JSON.stringify(result))
  return result
}

// ─── Assistant key ────────────────────────────────────────────────────────────
// Only a hash is stored, so the key can't be read back. Making a new one
// replaces the old one.

const hash = (key: string) => createHash('sha256').update(key).digest('hex')

export async function createAssistantKey(): Promise<string> {
  const key = `hcch_${randomBytes(24).toString('hex')}`
  await setSetting(SETTING_KEYS.ASSISTANT_KEY_HASH, hash(key))
  return key
}

export async function removeAssistantKey(): Promise<void> {
  await prisma.setting.deleteMany({ where: { key: SETTING_KEYS.ASSISTANT_KEY_HASH } })
}

export async function hasAssistantKey(): Promise<boolean> {
  return Boolean(await getSetting(SETTING_KEYS.ASSISTANT_KEY_HASH))
}

/** Whether a request carries the current key as "Authorization: Bearer <key>". */
export async function isAssistantRequest(req: Request): Promise<boolean> {
  const key = /^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization') ?? '')?.[1]
  if (!key) return false
  const saved = await getSetting(SETTING_KEYS.ASSISTANT_KEY_HASH)
  return Boolean(saved) && timingSafeEqual(Buffer.from(hash(key)), Buffer.from(saved!))
}
