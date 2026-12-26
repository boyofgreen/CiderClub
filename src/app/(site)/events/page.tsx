import type { Metadata } from 'next'
import Link from 'next/link'
import { prisma } from '@/lib/prisma'
import { openDaysPhrase } from '@/lib/hours'
import { getSiteHours } from '@/services/siteHours'
import { SITE } from '@/lib/siteInfo'
import { withUtm } from '@/lib/outbound'
import { MetaViewContent } from '@/components/MetaViewContent'
import { JsonLd, SITE_URL } from '@/lib/seo'
import { eventDateParts, formatEventDateTime, formatEventTime, toVenueIso, venueNow } from '@/lib/eventTime'
import { fetchTicketStatus } from '@/services/eventImport'

export const metadata: Metadata = {
  title: 'Events',
  description:
    'Supper clubs, release parties, tastings and cigar nights at Hill Country Cider House in Castroville and Comfort, Texas.',
  alternates: { canonical: '/events' },
}

// New events should appear as soon as they're saved, and the build has no database.
export const dynamic = 'force-dynamic'

const TYPE_LABELS: Record<string, string> = {
  RELEASE_PARTY: 'Release Party',
  TASTING: 'Tasting',
  FARM_VISIT: 'On the Farm',
  WORKSHOP: 'Workshop',
  OTHER: 'Event',
}

type Event = Awaited<ReturnType<typeof getEvents>>['upcoming'][number]

async function getEvents() {
  // Stored times are venue wall clock (see lib/eventTime), so compare against
  // Texas local time on the same scale rather than the server's UTC clock.
  const localNow = venueNow()
  try {
    const [upcoming, past] = await Promise.all([
      prisma.clubEvent.findMany({
        where: {
          isPublic: true,
          OR: [{ endsAt: { gte: localNow } }, { endsAt: null, startsAt: { gte: localNow } }],
        },
        orderBy: { startsAt: 'asc' },
      }),
      prisma.clubEvent.findMany({
        where: { isPublic: true, startsAt: { lt: localNow }, OR: [{ endsAt: null }, { endsAt: { lt: localNow } }] },
        orderBy: { startsAt: 'desc' },
        take: 6,
      }),
    ])
    return { upcoming: await refreshTicketStatuses(upcoming), past }
  } catch (err) {
    console.error('[events] failed to load events:', err)
    return { upcoming: [], past: [] }
  }
}

// How long a ticket page's sold-out status is trusted before re-checking.
const TICKET_STATUS_TTL_MS = 20 * 60 * 1000

type LoadedEvent = Awaited<ReturnType<typeof prisma.clubEvent.findMany>>[number]

/**
 * Re-check imported events against their ticket pages so a sell-out shows up
 * without anyone touching the dashboard. Each event is checked at most every
 * 20 minutes, with a short timeout, so a slow ticket site can't stall the page;
 * on any failure the last known status stands.
 */
async function refreshTicketStatuses(events: LoadedEvent[]): Promise<LoadedEvent[]> {
  const cutoff = Date.now() - TICKET_STATUS_TTL_MS
  return Promise.all(
    events.map(async (e) => {
      const stale = !e.ticketStatusCheckedAt || e.ticketStatusCheckedAt.getTime() < cutoff
      if (!e.sourceUrl || !e.ticketUrl || !stale) return e
      const pageStatus = await fetchTicketStatus(e.sourceUrl)
      // TicketsCandy removes the ticket listing once an event sells out. A
      // missing listing only means "sold out" if we've seen tickets on sale for
      // this event before; otherwise sales may simply not have opened yet.
      const status =
        pageStatus === 'NOT_LISTED'
          ? e.ticketStatus === 'AVAILABLE' || e.ticketStatus === 'SOLD_OUT'
            ? 'SOLD_OUT'
            : null
          : pageStatus
      const updated = await prisma.clubEvent
        .update({
          where: { id: e.id },
          data: { ticketStatusCheckedAt: new Date(), ...(status ? { ticketStatus: status } : {}) },
        })
        .catch(() => e)
      return updated
    })
  )
}

const isSoldOut = (e: Event) => Boolean(e.ticketUrl) && (e.soldOut || e.ticketStatus === 'SOLD_OUT')

function eventSchema(e: Event) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: e.title,
    description: e.description ?? undefined,
    startDate: toVenueIso(e.startsAt),
    endDate: e.endsAt ? toVenueIso(e.endsAt) : undefined,
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    image: e.imageUrl ? [e.imageUrl.startsWith('/') ? `${SITE_URL}${e.imageUrl}` : e.imageUrl] : undefined,
    location: {
      '@type': 'Place',
      name: e.location ?? SITE.name,
      address: e.location ?? SITE.address,
    },
    organizer: { '@type': 'Organization', name: SITE.name, url: SITE_URL },
    offers: e.ticketUrl
      ? {
          '@type': 'Offer',
          url: e.ticketUrl,
          availability: isSoldOut(e) ? 'https://schema.org/SoldOut' : 'https://schema.org/InStock',
          ...(e.priceText && /\d/.test(e.priceText)
            ? { price: e.priceText.replace(/[^\d.]/g, ''), priceCurrency: 'USD' }
            : {}),
        }
      : undefined,
  }
}

function EventCard({ e }: { e: Event }) {
  const d = eventDateParts(e.startsAt)
  const time = e.endsAt
    ? `${formatEventTime(e.startsAt)} – ${formatEventTime(e.endsAt)}`
    : formatEventTime(e.startsAt)

  return (
    <article
      className="grid gap-0 border md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]"
      style={{ borderColor: 'var(--hc-hairline)' }}
    >
      <div className="relative min-h-[220px]" style={{ background: 'var(--hc-deep, #221913)' }}>
        {e.imageUrl ? (
          // Remote ticketing CDNs vary per event, so a plain <img> rather than next/image.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={e.imageUrl}
            alt=""
            loading="lazy"
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <div className="hc-label" style={{ letterSpacing: '0.3em' }}>{d.month}</div>
            <div
              className="hc-display"
              style={{ fontSize: 96, lineHeight: 1, letterSpacing: '-0.05em', margin: '6px 0' }}
            >
              {d.day}
            </div>
            <div style={{ fontSize: 15, color: 'rgba(245,238,227,0.6)', fontWeight: 300 }}>{d.weekday}</div>
          </div>
        )}
      </div>

      <div style={{ padding: 'clamp(28px,4vw,48px)' }}>
        <p className="hc-eyebrow" style={{ marginBottom: 16 }}>
          {TYPE_LABELS[e.eventType] ?? 'Event'} · {d.weekday}, {d.month.charAt(0) + d.month.slice(1).toLowerCase()} {d.day}
        </p>
        <h2
          className="hc-display"
          style={{ fontSize: 'clamp(26px,3vw,40px)', lineHeight: 1.08, letterSpacing: '-0.035em', margin: '0 0 18px' }}
        >
          {e.title}
        </h2>
        <p style={{ fontSize: 16, color: 'rgba(245,238,227,0.72)', margin: '0 0 6px' }}>{time}</p>
        {e.location && (
          <p style={{ fontSize: 16, color: 'rgba(245,238,227,0.55)', fontWeight: 300, margin: 0 }}>{e.location}</p>
        )}
        {e.description && (
          <p
            style={{
              fontSize: 16.5,
              lineHeight: 1.7,
              color: 'rgba(245,238,227,0.66)',
              fontWeight: 300,
              margin: '22px 0 0',
              maxWidth: '60ch',
              whiteSpace: 'pre-line',
            }}
          >
            {e.description}
          </p>
        )}
        <div className="flex flex-wrap items-center" style={{ gap: 18, marginTop: 30 }}>
          {!e.ticketUrl ? (
            <p style={{ fontSize: 15.5, color: 'rgba(245,238,227,0.6)', margin: 0, letterSpacing: '0.01em' }}>
              No tickets required{e.priceText && /free/i.test(e.priceText) ? ' — free to attend' : ''}. Just come on by.
            </p>
          ) : isSoldOut(e) ? (
            <>
              <span
                aria-disabled="true"
                className="hc-btn"
                style={{
                  background: 'rgba(245,238,227,0.08)',
                  color: 'rgba(245,238,227,0.45)',
                  border: '1px solid rgba(245,238,227,0.14)',
                  cursor: 'not-allowed',
                  boxShadow: 'none',
                }}
              >
                Sold out
              </span>
              <span style={{ fontSize: 15, color: 'rgba(245,238,227,0.5)' }}>
                Follow us on{' '}
                <a href={SITE.instagram} target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'underline' }}>
                  Instagram
                </a>{' '}
                for the next one.
              </span>
            </>
          ) : (
            <>
              <a
                href={withUtm(e.ticketUrl, 'events')}
                target="_blank"
                rel="noopener noreferrer"
                data-meta-event="TicketClick"
                data-meta-event-name={e.title}
                data-cta-location="event_card"
                className="hc-btn hc-btn--accent"
              >
                Get tickets
              </a>
              {e.priceText && <span style={{ fontSize: 16, color: 'rgba(245,238,227,0.6)' }}>{e.priceText}</span>}
            </>
          )}
        </div>
      </div>
    </article>
  )
}

export default async function EventsPage() {
  const openDays = openDaysPhrase(await getSiteHours())

  const { upcoming, past } = await getEvents()

  return (
    <>
      <MetaViewContent name="Events" category="Events" />
      {upcoming.map((e) => (
        <JsonLd key={e.id} data={eventSchema(e)} />
      ))}

      <section className="hc-dark hc-section--top">
        <div className="hc-wrap">
          <p className="hc-eyebrow" style={{ marginBottom: 28 }}>
            On the calendar
          </p>
          <h1
            className="hc-display"
            style={{ fontSize: 'clamp(38px,6.4vw,100px)', lineHeight: 0.96, letterSpacing: '-0.042em', maxWidth: '18ch' }}
          >
            Come out and see us
          </h1>
          <p
            style={{
              fontSize: 19,
              lineHeight: 1.65,
              color: 'rgba(245,238,227,0.75)',
              maxWidth: '54ch',
              margin: '28px 0 0',
              fontWeight: 300,
            }}
          >
            Supper clubs in the orchard, release parties, tastings and cigar nights — in Castroville and
            out at Holiday Orchard in Comfort.
          </p>
        </div>
      </section>

      <section className="hc-dark" style={{ paddingBottom: 120 }}>
        <div className="hc-wrap" style={{ display: 'grid', gap: 32 }}>
          {upcoming.length > 0 ? (
            upcoming.map((e) => <EventCard key={e.id} e={e} />)
          ) : (
            <div className="border text-center" style={{ borderColor: 'var(--hc-hairline)', padding: '64px 24px' }}>
              <p className="hc-display" style={{ fontSize: 28, margin: '0 0 12px' }}>
                Nothing on the calendar just yet
              </p>
              <p style={{ fontSize: 16.5, color: 'rgba(245,238,227,0.62)', fontWeight: 300, margin: '0 0 28px' }}>
                New dates go up on Instagram first — or swing by the tasting room{openDays ? `, open ${openDays}` : ''}.
              </p>
              <div className="flex flex-wrap justify-center" style={{ gap: 14 }}>
                <a href={SITE.instagram} target="_blank" rel="noopener noreferrer" className="hc-btn hc-btn--accent">
                  Follow on Instagram
                </a>
                <Link href="/tasting-room" className="hc-btn hc-btn--outline">
                  Tasting room hours
                </Link>
              </div>
            </div>
          )}
        </div>
      </section>

      {past.length > 0 && (
        <section className="hc-deep hc-section">
          <div className="hc-wrap">
            <p className="hc-eyebrow" style={{ marginBottom: 32 }}>
              Recently
            </p>
            <div className="hc-rows">
              {past.map((e) => (
                <div key={e.id} className="hc-hours-row">
                  <span>{e.title}</span>
                  <span style={{ color: 'rgba(245,238,227,0.5)' }}>{formatEventDateTime(e.startsAt).split(',').slice(0, 3).join(',')}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}
    </>
  )
}
