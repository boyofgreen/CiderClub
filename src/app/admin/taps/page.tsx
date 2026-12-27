import type { Metadata } from 'next'
import { prisma } from '@/lib/prisma'
import { getTapNotifyEmails } from '@/lib/settings'
import { TAP_COUNT, suggestedNote } from '@/lib/taps'
import { VENUE_TIME_ZONE } from '@/lib/eventTime'
import { TapList } from './TapList'
import { TapRecipients } from './TapRecipients'

export const metadata: Metadata = { title: "What's on Tap" }

const tappedOn = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: VENUE_TIME_ZONE })

/** Ciders members can pick from this quarter, the same quarter the club page shows. */
async function currentQuarterProductIds(): Promise<Set<string>> {
  const quarter = await prisma.quarter.findFirst({
    where: {
      startsAt: { lte: new Date() },
      status: { notIn: ['CANCELLED', 'ARCHIVED'] },
      products: { some: { product: { isActive: true } } },
    },
    orderBy: { startsAt: 'desc' },
    select: { products: { select: { productId: true } } },
  })
  return new Set(quarter?.products.map((p) => p.productId))
}

export default async function TapsPage() {
  const [taps, products, thisQuarter, recipients] = await Promise.all([
    prisma.tap.findMany(),
    prisma.product.findMany({
      where: { isActive: true },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, description: true },
    }),
    currentQuarterProductIds(),
    getTapNotifyEmails(),
  ])
  const byNumber = new Map(taps.map((t) => [t.number, t]))

  return (
    <div className="space-y-6">
      <h1 style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontWeight: 400, fontSize: 'clamp(22px,3vw,30px)', color: 'var(--ink)' }}>
        What&apos;s on Tap
      </h1>
      <TapList
        taps={Array.from({ length: TAP_COUNT }, (_, i) => {
          const tap = byNumber.get(i + 1)
          return {
            number: i + 1,
            name: tap?.name ?? null,
            productId: tap?.productId ?? null,
            note: tap?.note ?? '',
            tappedAt: tap?.tappedAt?.toISOString() ?? null,
            tappedOn: tap?.tappedAt ? tappedOn.format(tap.tappedAt) : null,
          }
        })}
        ciders={products.map((p) => ({
          id: p.id,
          name: p.name,
          note: suggestedNote(p.description),
          thisQuarter: thisQuarter.has(p.id),
        }))}
        recipients={recipients}
      />
      <TapRecipients saved={recipients.join(', ')} />
    </div>
  )
}
