import { prisma } from '@/lib/prisma'
import { baseTemplate } from '@/lib/emailTemplates'
import { venueNow } from '@/lib/eventTime'
import { appUrl } from '@/lib/resend'
import { SETTING_KEYS } from '@/lib/settings'
import { SITE } from '@/lib/siteInfo'
import { sendEmail } from '@/services/email/sender'

// The weekly list goes out Sunday morning, Texas time.
const WEEKLY_DAY = 0 // Sunday
const WEEKLY_HOUR = 8
const DAY_MS = 24 * 60 * 60 * 1000

interface SupplyLine {
  item: string
  notes: string | null
  requestedBy: string | null
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function supplyEmail(heading: string, intro: string, lines: SupplyLine[]): string {
  const rows = lines
    .map(
      (l) => `<tr>
        <td><strong>${esc(l.item)}</strong>${l.notes ? `<br/>${esc(l.notes).replace(/\n/g, '<br/>')}` : ''}</td>
        <td>${esc(l.requestedBy ?? '')}</td>
      </tr>`
    )
    .join('')
  return baseTemplate(
    `<h2>${heading}</h2>
    <p>${intro}</p>
    <table class="order">
      <tr><th>Item</th><th>Requested by</th></tr>
      ${rows}
    </table>
    <p style="text-align:center"><a class="btn" href="${appUrl}/admin/dashboard">Open the list</a></p>`,
    {
      wordmark: SITE.name,
      tagline: 'Tasting room supplies',
      footerHtml: '<p>Sent by the Cider Club admin dashboard.</p>',
    }
  )
}

/** Tell the cider house inbox about supplies that were just requested. */
export async function sendSupplyRequestEmail(lines: SupplyLine[]): Promise<void> {
  await sendEmail({
    to: SITE.email,
    subject: `Supply request: ${lines.map((l) => l.item).join(', ')}`,
    html: supplyEmail('New supply request', 'The tasting room needs:', lines),
    type: 'SUPPLY_REQUEST',
  })
}

/** Date (YYYY-MM-DD) of the latest weekly send time at or before `now`, a venue wall-clock Date. */
export function weeklySendDate(now: Date): string {
  const shifted = new Date(now.getTime() - WEEKLY_HOUR * 60 * 60 * 1000)
  const daysSince = (shifted.getUTCDay() - WEEKLY_DAY + 7) % 7
  return new Date(shifted.getTime() - daysSince * DAY_MS).toISOString().slice(0, 10)
}

/** Record this week's send. Only one caller per week gets true, even across app instances. */
async function claimWeek(week: string): Promise<boolean> {
  const key = SETTING_KEYS.SUPPLY_LIST_LAST_WEEK
  const created = await prisma.setting.createMany({ data: [{ key, value: week }], skipDuplicates: true })
  if (created.count === 1) return true
  const updated = await prisma.setting.updateMany({ where: { key, value: { not: week } }, data: { value: week } })
  return updated.count === 1
}

/**
 * Email everything still on the list, once a week. Safe to call as often as you
 * like. A week with an empty list is still claimed, so a request made later that
 * week doesn't trigger the weekly email on top of its own.
 */
export async function sendWeeklySupplyList(now: Date = venueNow()): Promise<void> {
  if (!(await claimWeek(weeklySendDate(now)))) return

  const open = await prisma.supplyRequest.findMany({ where: { status: 'OPEN' }, orderBy: { createdAt: 'asc' } })
  if (open.length === 0) return

  await sendEmail({
    to: SITE.email,
    subject: `Weekly supply list: ${open.length} ${open.length === 1 ? 'item' : 'items'} to buy`,
    html: supplyEmail('Weekly supply list', 'Still on the tasting room shopping list:', open),
    type: 'SUPPLY_LIST',
  })
}
