import { unstable_noStore as noStore } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { baseTemplate } from '@/lib/emailTemplates'
import { appUrl } from '@/lib/resend'
import { getTapNotifyEmails } from '@/lib/settings'
import { SITE } from '@/lib/siteInfo'
import { sendEmail } from '@/services/email/sender'

/** What to put on a tap: a club cider, or anything else by name. */
export interface TapPour {
  productId?: string
  otherName?: string
  note?: string
}

/** The tap changed since the page was loaded, or the request makes no sense for it. */
export class TapError extends Error {}

export interface TapUpdate {
  /** The keg on the tap is empty: email the team, with the replacement if there is one */
  kicked: boolean
  /** What is on the tap from now on, or null to leave it empty */
  pour: TapPour | null
  /** tappedAt of the keg the sender was looking at, or null for an empty tap */
  expectedTappedAt: Date | null
}

async function resolvePour(pour: TapPour) {
  const note = pour.note || null
  if (!pour.productId) return { productId: null, name: pour.otherName!, note }
  const product = await prisma.product.findUnique({ where: { id: pour.productId }, select: { id: true, name: true } })
  if (!product) throw new TapError('That cider is no longer in the product list.')
  return { productId: product.id, name: product.name, note }
}

/** Change one tap. Returns who was emailed about a kicked keg, and who couldn't be. */
export async function updateTap(number: number, { kicked, pour, expectedTappedAt }: TapUpdate) {
  if (kicked && !expectedTappedAt) throw new TapError('That tap is already empty.')

  const next = pour ? await resolvePour(pour) : { productId: null, name: null, note: null }
  // A correction keeps the date the keg went on
  const tappedAt = !pour ? null : kicked || !expectedTappedAt ? new Date() : expectedTappedAt

  await prisma.tap.createMany({ data: [{ number }], skipDuplicates: true })
  const before = await prisma.tap.findUnique({ where: { number } })
  // Matching on tappedAt means a double click or a second person can't kick the same keg twice
  const { count } = await prisma.tap.updateMany({
    where: { number, tappedAt: expectedTappedAt },
    data: { ...next, tappedAt },
  })
  if (count === 0) throw new TapError('Someone else just changed that tap. Check what it says now and try again.')

  if (!kicked) return { emailed: [], failed: [] }
  return sendTapKickedEmail(number, before?.name ?? 'Unknown', next.name)
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

async function sendTapKickedEmail(number: number, kicked: string, replacement: string | null) {
  const subject = replacement
    ? `Tap ${number}: ${kicked} kicked, ${replacement === kicked ? 'fresh keg on' : `${replacement} now on`}`
    : `Tap ${number}: ${kicked} kicked, tap is empty`
  const html = baseTemplate(
    `<h2>${esc(kicked)} just kicked</h2>
    <table class="order">
      <tr><th>Tap</th><th>Kicked</th><th>Now pouring</th></tr>
      <tr>
        <td>${number}</td>
        <td><strong>${esc(kicked)}</strong></td>
        <td>${
          !replacement
            ? 'Nothing yet'
            : `<strong>${esc(replacement)}</strong>${replacement === kicked ? ' (fresh keg)' : ''}`
        }</td>
      </tr>
    </table>
    <p>The website's tap list is already up to date.</p>
    <p style="text-align:center"><a class="btn" href="${appUrl}/admin/taps">Open the tap list</a></p>`,
    {
      wordmark: SITE.name,
      tagline: "What's on tap",
      footerHtml: '<p>Sent by the Cider Club admin dashboard.</p>',
    }
  )

  const to = await getTapNotifyEmails()
  const sent = await Promise.all(to.map((email) => sendEmail({ to: email, subject, html, type: 'TAP_KICKED' })))
  return { emailed: to.filter((_, i) => sent[i]), failed: to.filter((_, i) => !sent[i]) }
}

// ─── Website ──────────────────────────────────────────────────────────────────

export interface PublicTap {
  number: number
  name: string
  note: string | null
  imageUrl: string | null
}

let lastRead: PublicTap[] | null = null

/**
 * What the website shows, in tap order. Null until the first tap has been set
 * up. Never cached, so a change shows on the next page load. If the database
 * can't be reached the page still loads, with the last list read.
 */
export async function getPublicTaps(): Promise<PublicTap[] | null> {
  noStore()
  try {
    const rows = await prisma.tap.findMany({
      orderBy: { number: 'asc' },
      include: { product: { select: { imageUrl: true } } },
    })
    lastRead = rows.length
      ? rows.flatMap((t) =>
          t.name ? [{ number: t.number, name: t.name, note: t.note, imageUrl: t.product?.imageUrl ?? null }] : []
        )
      : null
  } catch (error) {
    console.error('[taps] Could not load the tap list:', error)
  }
  return lastRead
}
