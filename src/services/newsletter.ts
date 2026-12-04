/**
 * Newsletter for regular customers (not club members).
 *
 * Contacts come from Square's "Email Subscribers" segment — the customers who
 * opted into marketing email in Square. They're stored here, pushed into a
 * Resend segment, and newsletters go out as a Resend Broadcast to it.
 *
 * Who receives a newsletter: still subscribed in Square, never unsubscribed
 * through us, and not a current club member (they hear from us already).
 * An unsubscribe through us is permanent; a sync never undoes it.
 */
import { prisma } from '@/lib/prisma'
import { squareClient } from '@/lib/square'
import { SITE } from '@/lib/siteInfo'
import { baseTemplate, interpolate } from '@/lib/emailTemplates'
import { getSetting, setSetting, SETTING_KEYS } from '@/lib/settings'
import { sendEmail } from '@/services/email/sender'
import * as resend from '@/lib/resendMarketing'

const SQUARE_SEGMENT_NAME = 'Email Subscribers'
const RESEND_SEGMENT_NAME = 'Hill Country Cider House newsletter'

/** Resend's free marketing plan covers this many contacts. */
export const FREE_PLAN_CONTACTS = 1000

/** Club members who still get club email (cancelled members are regular customers again). */
async function clubMemberEmails(): Promise<Set<string>> {
  const members = await prisma.member.findMany({
    where: { status: { not: 'CANCELLED' } },
    select: { email: true },
  })
  return new Set(members.map((m) => m.email.toLowerCase()))
}

async function ensureResendSegment(): Promise<string> {
  const existing = await getSetting(SETTING_KEYS.NEWSLETTER_SEGMENT_ID)
  if (existing) return existing
  const { id } = await resend.createSegment(RESEND_SEGMENT_NAME)
  await setSetting(SETTING_KEYS.NEWSLETTER_SEGMENT_ID, id)
  return id
}

// ─── Square ───────────────────────────────────────────────────────────────────

type SquareSubscriber = { email: string; firstName: string | null; lastName: string | null; squareCustomerId: string }

/** Everyone in Square's Email Subscribers segment who hasn't unsubscribed there, one entry per email. */
async function fetchSquareSubscribers(): Promise<SquareSubscriber[]> {
  let segmentId: string | undefined
  for await (const seg of await squareClient.customers.segments.list()) {
    if (seg.name === SQUARE_SEGMENT_NAME) segmentId = seg.id
  }
  if (!segmentId) throw new Error(`Square has no "${SQUARE_SEGMENT_NAME}" customer segment.`)

  const byEmail = new Map<string, SquareSubscriber>()
  const optedOut = new Set<string>()
  let cursor: string | undefined
  do {
    const res = await squareClient.customers.search({
      limit: BigInt(100),
      cursor,
      query: { filter: { segmentIds: { all: [segmentId] } } },
    })
    for (const c of res.customers ?? []) {
      const email = c.emailAddress?.trim().toLowerCase()
      if (!email || !c.id) continue
      // Several Square profiles can share an email; one opt-out is enough to exclude it
      if (c.preferences?.emailUnsubscribed) {
        optedOut.add(email)
        continue
      }
      if (!byEmail.has(email)) {
        byEmail.set(email, {
          email,
          firstName: c.givenName?.trim() || null,
          lastName: c.familyName?.trim() || null,
          squareCustomerId: c.id,
        })
      }
    }
    cursor = res.cursor || undefined
  } while (cursor)

  optedOut.forEach((email) => byEmail.delete(email))
  return [...byEmail.values()]
}

// ─── Sync ─────────────────────────────────────────────────────────────────────

export interface SyncResult {
  inSquare: number
  added: number
  removed: number
  /** Contacts Resend refused (e.g. malformed addresses); see syncError on each */
  skipped: number
  unsubscribedSinceLastSync: number
  receiving: number
}

/**
 * Bring the contact list up to date with Square and Resend:
 *  1. pick up anyone who used Resend's unsubscribe link,
 *  2. refresh the list from Square's Email Subscribers segment,
 *  3. add newly eligible contacts to the Resend segment and take out anyone
 *     who no longer qualifies.
 */
export async function syncNewsletterContacts(): Promise<SyncResult> {
  const segmentId = await ensureResendSegment()

  // 1. Unsubscribes recorded by Resend (the link in every newsletter)
  let unsubscribedSinceLastSync = 0
  for (const c of await resend.listSegmentContacts(segmentId)) {
    if (!c.unsubscribed) continue
    const r = await prisma.marketingContact.updateMany({
      where: { email: c.email.toLowerCase(), unsubscribed: false },
      data: { unsubscribed: true, unsubscribedAt: new Date(), unsubscribeReason: 'LINK' },
    })
    unsubscribedSinceLastSync += r.count
  }

  // 2. Square
  const subscribers = await fetchSquareSubscribers()
  const now = new Date()
  for (const s of subscribers) {
    await prisma.marketingContact.upsert({
      where: { email: s.email },
      create: { ...s, squareSubscribed: true, lastSyncedAt: now },
      update: {
        firstName: s.firstName,
        lastName: s.lastName,
        squareCustomerId: s.squareCustomerId,
        squareSubscribed: true,
        lastSyncedAt: now,
      },
    })
  }
  // Left the segment or unsubscribed in Square
  await prisma.marketingContact.updateMany({
    where: { email: { notIn: subscribers.map((s) => s.email) }, squareSubscribed: true },
    data: { squareSubscribed: false, lastSyncedAt: now },
  })

  // 3. Resend segment membership
  const members = await clubMemberEmails()
  const contacts = await prisma.marketingContact.findMany()
  let added = 0
  let removed = 0
  let skipped = 0
  for (const c of contacts) {
    const eligible = c.squareSubscribed && !c.unsubscribed && !members.has(c.email)
    try {
      if (eligible && !c.inResend) {
        if (!VALID_EMAIL.test(c.email)) throw new ContactRejected('Not a valid email address')
        const placed = await addToResend(c, segmentId)
        if (placed) added++
      } else if (!eligible && c.inResend) {
        await resend.removeContactFromSegment(c.email, segmentId)
        await prisma.marketingContact.update({ where: { id: c.id }, data: { inResend: false, syncError: null } })
        removed++
      } else if (!eligible && c.syncError) {
        await prisma.marketingContact.update({ where: { id: c.id }, data: { syncError: null } })
      }
    } catch (err) {
      // One bad contact shouldn't stop the rest. Anything else (auth, rate limit,
      // Resend down) still stops the sync — rerunning picks up where it left off.
      const reason = rejectionReason(err)
      if (!reason) throw err
      await prisma.marketingContact.update({ where: { id: c.id }, data: { syncError: reason } })
      skipped++
    }
  }

  await setSetting(SETTING_KEYS.NEWSLETTER_LAST_SYNC, new Date().toISOString())
  const receiving = await prisma.marketingContact.count({ where: { inResend: true } })
  return { inSquare: subscribers.length, added, removed, skipped, unsubscribedSinceLastSync, receiving }
}

// Deliberately loose: just enough to keep obvious typos out of Resend
const VALID_EMAIL = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i

class ContactRejected extends Error {}

/** A reason to show for a contact Resend wouldn't take, or null if the error isn't about the contact. */
function rejectionReason(err: unknown): string | null {
  if (err instanceof ContactRejected) return err.message
  if (err instanceof resend.ResendApiError && [400, 404, 409, 422].includes(err.status)) {
    return err.message || `Resend rejected it (${err.status})`
  }
  return null
}

/**
 * Put a contact in the Resend segment. Resend contacts are account-wide, so
 * one may already exist — and if it's unsubscribed there, respect that.
 * Returns whether the contact ended up in the segment.
 */
async function addToResend(
  c: { id: string; email: string; firstName: string | null; lastName: string | null },
  segmentId: string
): Promise<boolean> {
  try {
    await resend.createContact({ email: c.email, firstName: c.firstName, lastName: c.lastName, segmentId })
  } catch (err) {
    const existing = await resend.getContact(c.email)
    if (!existing) throw err
    if (existing.unsubscribed) {
      await prisma.marketingContact.update({
        where: { id: c.id },
        data: { unsubscribed: true, unsubscribedAt: new Date(), unsubscribeReason: 'LINK' },
      })
      return false
    }
    await resend.addContactToSegment(c.email, segmentId)
  }
  await prisma.marketingContact.update({ where: { id: c.id }, data: { inResend: true, syncError: null } })
  return true
}

// ─── Unsubscribes ─────────────────────────────────────────────────────────────

/** Record an unsubscribe (from the Resend webhook, a complaint, or an admin) and stop sending. */
export async function unsubscribeContact(email: string, reason: 'LINK' | 'COMPLAINT' | 'ADMIN'): Promise<boolean> {
  const contact = await prisma.marketingContact.findUnique({ where: { email: email.toLowerCase() } })
  if (!contact) return false
  if (!contact.unsubscribed) {
    await prisma.marketingContact.update({
      where: { id: contact.id },
      data: { unsubscribed: true, unsubscribedAt: new Date(), unsubscribeReason: reason },
    })
  }
  // Mark it in Resend too, so no broadcast reaches them even before the next sync
  if (reason !== 'LINK' && contact.inResend) {
    await resend.updateContact(contact.email, { unsubscribed: true }).catch((err) =>
      console.error('[newsletter] Resend unsubscribe failed:', err)
    )
  }
  return true
}

/** Admin-only: put someone back on the list (e.g. they asked to rejoin). */
export async function resubscribeContact(id: string): Promise<void> {
  const contact = await prisma.marketingContact.findUniqueOrThrow({ where: { id } })
  await prisma.marketingContact.update({
    where: { id },
    data: { unsubscribed: false, unsubscribedAt: null, unsubscribeReason: null },
  })
  if (contact.inResend) await resend.updateContact(contact.email, { unsubscribed: false })
}

// ─── Sending ──────────────────────────────────────────────────────────────────

const UNSUBSCRIBE_PLACEHOLDER = '{{{RESEND_UNSUBSCRIBE_URL}}}'

/** The customer letterhead: house name instead of club, and a footer with our address and unsubscribe link. */
export function newsletterLetterhead(contentHtml: string, unsubscribeUrl = UNSUBSCRIBE_PLACEHOLDER): string {
  return baseTemplate(contentHtml, {
    wordmark: SITE.name,
    tagline: 'Castroville &amp; Comfort, Texas',
    footerHtml: `
    <p>You're receiving this because you signed up for emails from ${SITE.name}.</p>
    <p>${SITE.name} · ${SITE.address}</p>
    <p><a href="${unsubscribeUrl}">Unsubscribe</a></p>`,
  })
}

/**
 * Turn the editor's {{firstName}}-style placeholders into Resend's per-contact
 * ones. Subjects only get generic text, since Resend documents contact
 * placeholders for the body only.
 */
export function toBroadcastPlaceholders(html: string): string {
  return html
    .replace(/\{\{\s*firstName\s*\}\}/g, '{{{contact.first_name|there}}}')
    .replace(/\{\{\s*lastName\s*\}\}/g, '{{{contact.last_name|}}}')
    .replace(/\{\{\s*email\s*\}\}/g, '{{{contact.email|}}}')
}

export function subjectWithoutPlaceholders(subject: string): string {
  return subject
    // "Holiday ciders, {{firstName}}!" → "Holiday ciders!" (take the comma with it)
    .replace(/[,\s]*\{\{\s*(?:firstName|lastName|email)\s*\}\}/g, '')
    .replace(/^[\s,]+/, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

/** True when a campaign is addressed to the customer newsletter list. */
export function isNewsletterCampaign(recipientFilter: string | null): boolean {
  if (!recipientFilter) return false
  try {
    let parsed: unknown = JSON.parse(recipientFilter)
    if (typeof parsed === 'string') parsed = JSON.parse(parsed)
    const status = (parsed as { status?: unknown } | null)?.status
    return status === 'CUSTOMERS' || (Array.isArray(status) && status.includes('CUSTOMERS'))
  } catch {
    return false
  }
}

/** Sync, then send a campaign to the newsletter list as one Resend Broadcast. */
export async function sendNewsletter(campaignId: string): Promise<{ sent: number }> {
  // Claim the campaign so a double-click can't send it twice
  const claimed = await prisma.campaign.updateMany({
    where: { id: campaignId, status: 'DRAFT' },
    data: { status: 'SENDING' },
  })
  if (claimed.count === 0) throw new Error('This campaign has already been sent or is sending.')

  try {
    const campaign = await prisma.campaign.findUniqueOrThrow({ where: { id: campaignId } })
    const sync = await syncNewsletterContacts()
    if (sync.receiving === 0) throw new Error('Nobody is on the newsletter list yet.')

    const [segmentId, from, replyTo] = await Promise.all([
      ensureResendSegment(),
      getSetting(SETTING_KEYS.NEWSLETTER_FROM),
      getSetting(SETTING_KEYS.NEWSLETTER_REPLY_TO),
    ])
    const broadcast = await resend.sendBroadcast({
      segmentId,
      from: from || 'Hill Country Cider House <hello@hillcountryciderhouse.com>',
      replyTo: replyTo || undefined,
      subject: subjectWithoutPlaceholders(campaign.subject),
      html: newsletterLetterhead(toBroadcastPlaceholders(campaign.bodyHtml)),
      name: `${campaign.subject} (${new Date().toISOString().slice(0, 10)})`,
    })

    await prisma.campaign.update({
      where: { id: campaignId },
      data: { status: 'SENT', sentAt: new Date(), sentCount: sync.receiving, resendBroadcastId: broadcast.id },
    })
    return { sent: sync.receiving }
  } catch (err) {
    await prisma.campaign.update({ where: { id: campaignId }, data: { status: 'DRAFT' } })
    throw err
  }
}

/** One preview copy through the normal email path, with sample personalization. */
export async function sendNewsletterTest(to: string, subject: string, bodyHtml: string): Promise<void> {
  const vars = { firstName: 'Jane', lastName: 'Doe', email: to }
  await sendEmail({
    to,
    subject: `[Test] ${subjectWithoutPlaceholders(subject)}`,
    html: newsletterLetterhead(interpolate(bodyHtml, vars), '#'),
    type: 'NEWSLETTER_TEST',
  })
}
