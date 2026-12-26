import { createHash, randomBytes, timingSafeEqual } from 'crypto'
import { unstable_noStore as noStore } from 'next/cache'
import type { Prisma } from 'prisma-generated'
import { prisma } from '@/lib/prisma'
import { SETTING_KEYS, getSetting, setSetting } from '@/lib/settings'
import {
  DAYS, DEFAULT_HOURS, HoursError, applyHoursChange, describeChanges, formatDate, formatHours, readText, todayInTexas,
  unexpiredNotice, upcomingSpecials, type SiteHours,
} from '@/lib/hours'

let lastRead: SiteHours | null = null

interface SavedHours {
  version: number
  hours: SiteHours
}

async function readHours(): Promise<SavedHours> {
  const row = await prisma.siteHoursVersion.findFirst({ orderBy: { version: 'desc' } })
  return row ? { version: row.version, hours: asHours(row.data) } : { version: 0, hours: DEFAULT_HOURS }
}

const asHours = (data: unknown) => data as SiteHours

/**
 * Hours for the public pages. Never cached, so a change shows on the next page
 * load. If the database can't be reached the page still loads, with the last
 * hours read.
 */
export async function getSiteHours(): Promise<SiteHours> {
  noStore()
  try {
    lastRead = (await readHours()).hours
    return lastRead
  } catch (error) {
    console.error('[site-hours] Could not load hours:', error)
    return lastRead ?? DEFAULT_HOURS
  }
}

/** Hours in the same shape a change is sent in. */
function describeHours(hours: SiteHours) {
  const today = todayInTexas()
  return {
    weekly: Object.fromEntries(DAYS.map((d) => [d, formatHours(hours.weekly[d])])),
    special: Object.fromEntries(
      upcomingSpecials(hours, today).map((s) => [
        s.date,
        { day: formatDate(s.date), hours: formatHours(s.hours), ...(s.note ? { note: s.note } : {}) },
      ]),
    ),
    notice: unexpiredNotice(hours, today),
  }
}

export async function currentHours() {
  const { version, hours } = await readHours()
  return { version, hours: describeHours(hours) }
}

const HISTORY_LENGTH = 20

/** The latest versions, newest first. */
export async function hoursHistory() {
  const rows = await prisma.siteHoursVersion.findMany({ orderBy: { version: 'desc' }, take: HISTORY_LENGTH })
  const saved = rows.map((r) => ({
    version: r.version,
    saved_at: r.createdAt.toISOString(),
    reason: r.reason,
    hours: describeHours(asHours(r.data)),
  }))
  if (rows.length === HISTORY_LENGTH) return { versions: saved }
  const start = { version: 0, saved_at: null, reason: 'The hours the website started with', hours: describeHours(DEFAULT_HOURS) }
  return { versions: [...saved, start] }
}

/** The hours changed since the sender last read them. */
export class HoursConflict extends Error {}

const conflict = (version: number) =>
  new HoursConflict(`The hours have changed. The current version is ${version}. Read them again before sending a change.`)

async function restoreVersion(version: unknown): Promise<SiteHours> {
  const row = Number.isInteger(version)
    ? await prisma.siteHoursVersion.findUnique({ where: { version: version as number } })
    : null
  if (!row && version !== 0) throw new HoursError('"restore_version" is not a saved version. See the history for the ones there are.')
  const hours = row ? asHours(row.data) : DEFAULT_HOURS
  const today = todayInTexas()
  return { ...hours, special: upcomingSpecials(hours, today), notice: unexpiredNotice(hours, today) }
}

/**
 * Applies a change, or goes back to an earlier version, and saves the result as
 * a new version. With `dryRun`, everything is checked but nothing is saved.
 */
export async function changeSiteHours(body: unknown, dryRun = false) {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new HoursError('Send a JSON object.')
  const { expected_version, restore_version, reason: rawReason, ...change } = body as Record<string, unknown>
  const reason = readText(rawReason, 'The reason', 200)
  if (expected_version !== undefined && !Number.isInteger(expected_version)) {
    throw new HoursError('"expected_version" must be a whole number.')
  }
  if (restore_version !== undefined && Object.keys(change).length) {
    throw new HoursError('Send "restore_version" on its own, without other changes.')
  }

  const today = todayInTexas()
  const { version, hours: before } = await readHours()
  if (expected_version !== undefined && expected_version !== version) throw conflict(version)
  const after = restore_version !== undefined ? await restoreVersion(restore_version) : applyHoursChange(before, change, today)
  const changes = describeChanges(before, after, today)

  const result = {
    published: !dryRun && changes.length > 0,
    version: changes.length ? version + 1 : version,
    changes,
    hours: describeHours(after),
    previous: describeHours(before),
  }
  if (!result.published) return result

  try {
    await prisma.siteHoursVersion.create({
      data: { version: result.version, data: after as unknown as Prisma.InputJsonValue, reason: reason ?? null },
    })
  } catch (error) {
    // Someone else saved this version number first
    if ((error as { code?: string }).code === 'P2002') throw conflict(result.version)
    throw error
  }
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
