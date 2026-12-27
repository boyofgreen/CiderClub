import type { Metadata } from 'next'
import { Hero } from '@/components/site/Hero'
import { Photo } from '@/components/site/Photo'
import { HoursRows } from '@/components/site/HoursRows'
import { SITE } from '@/lib/siteInfo'
import { openDaysPhrase } from '@/lib/hours'
import { getSiteHours } from '@/services/siteHours'
import { getPublicTaps, type PublicTap } from '@/services/taps'
import { withUtm } from '@/lib/outbound'
import { MetaViewContent } from '@/components/MetaViewContent'

export async function generateMetadata(): Promise<Metadata> {
  const openDays = openDaysPhrase(await getSiteHours())
  return {
    title: 'Tasting Room',
    description: `Eight ciders on tap and twenty-plus in bottle at 405 HWY 90 West in Castroville, twenty minutes west of San Antonio. Family friendly${openDays ? `, open ${openDays}` : ''}.`,
    alternates: { canonical: '/tasting-room' },
  }
}

const FACTS = [
  ['Flights', 'Four pours, your pick'],
  ['Family', 'All ages welcome'],
  ['Non-Alc', 'Always one on tap'],
  ['Private', 'Book the whole room'],
]

/** Shown until the tap list has been set up at /admin/taps. */
const BOARD: Array<[string, string, string]> = [
  ['/photos/bottle-pinkerton.webp', 'Pinkerton', 'Dry, bright, a little tannic'],
  ['/photos/bottle-peach.webp', 'Peach', 'Orchard sweet, Texas summer'],
  ['/photos/bottle-blueberry.webp', 'Blueberry Buckle', 'Sweet, jammy, dessert in a glass'],
  ['/photos/bottle-grenadine.webp', 'Grenadine', 'Pomegranate, tart finish'],
]

const STRIP: Array<[string, string]> = [
  ['/brand/storefront.jpg', 'The storefront on HWY 90'],
  ['/site/cider-flight.webp', 'A flight of cider'],
  ['/brand/bottles-shelf.jpg', 'Bottles on the shelf'],
  ['/photos/social-april.webp', 'An afternoon at the cider house'],
]

export default async function TastingRoomPage() {
  const [hours, taps] = await Promise.all([getSiteHours(), getPublicTaps()])
  const openDays = openDaysPhrase(hours)

  return (
    <>
      <MetaViewContent name="Tasting Room" category="Visit" />
      <Hero
        src="/site/tasting-room-sign.webp"
        alt="Hill Country Cider House tasting room sign"
        vh={80}
        minHeight={480}
        scrimV="linear-gradient(180deg,rgba(20,16,12,0.55) 0%,rgba(20,16,12,0.28) 30%,rgba(20,16,12,0.72) 62%,rgba(20,16,12,0.95) 100%)"
        scrimH="linear-gradient(90deg,rgba(20,16,12,0.7) 0%,rgba(20,16,12,0.25) 55%,rgba(20,16,12,0) 100%)"
      >
        <p className="hc-eyebrow">405 HWY 90 West · Castroville</p>
        <h1
          className="hc-display"
          style={{
            fontSize: 'clamp(38px,6.6vw,104px)',
            lineHeight: 0.95,
            letterSpacing: '-0.042em',
            maxWidth: '18ch',
          }}
        >
          The tasting room
        </h1>
        <p
          style={{
            fontSize: 19,
            lineHeight: 1.65,
            color: 'rgba(245,238,227,0.78)',
            maxWidth: '52ch',
            margin: '28px 0 0',
            fontWeight: 300,
          }}
        >
          {openDays ? `Open ${openDays}, twenty` : 'Twenty'} minutes west of San Antonio. Pull off the highway, take
          a stool, and stay a while.
        </p>
      </Hero>

      {/* ── What to expect ──────────────────────────────────────────────── */}
      <section className="hc-bone hc-section">
        <div className="hc-wrap hc-grid-2" style={{ alignItems: 'center' }}>
          <Photo
            src="/photos/tasting-room-crowd.webp"
            alt="A busy afternoon in the tasting room"
            height={620}
            sizes="(max-width: 900px) 100vw, 50vw"
            className="hc-img--md"
          />
          <div>
            <p className="hc-eyebrow">What to expect</p>
            <h2
              className="hc-display"
              style={{ fontSize: 'clamp(34px,4.2vw,60px)', lineHeight: 1.03, margin: '0 0 30px' }}
            >
              Sips are always free
            </h2>
            <p className="hc-lede" style={{ marginBottom: 22, maxWidth: '52ch' }}>
              Eight ciders on tap — always one with no alcohol — and more than twenty in bottle. Never
              had a dry cider? Say so. We&rsquo;ll walk you down the board until something lands.
            </p>
            <p className="hc-lede" style={{ marginBottom: 40, maxWidth: '52ch' }}>
              Kids are welcome, dogs are welcome on the patio, and the pizza next door travels well.
            </p>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 1,
                background: 'var(--hc-hairline-light)',
              }}
            >
              {FACTS.map(([label, value], i) => (
                <div
                  key={label}
                  style={{
                    background: 'var(--hc-bone)',
                    padding: i % 2 === 0 ? '24px 24px 24px 0' : 24,
                  }}
                >
                  <div className="hc-label" style={{ marginBottom: 8 }}>
                    {label}
                  </div>
                  <div style={{ fontSize: 17 }}>{value}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ── On the board ────────────────────────────────────────────────── */}
      <section className="hc-dark hc-section">
        <div className="hc-wrap">
          <p className="hc-eyebrow" style={{ marginBottom: 24 }}>
            On the board
          </p>
          <h2
            className="hc-display"
            style={{ fontSize: 'clamp(34px,4.2vw,62px)', margin: '0 0 56px' }}
          >
            {taps ? <>What&rsquo;s on tap</> : <>What&rsquo;s pouring now</>}
          </h2>
          {taps ? <TapBoard taps={taps} /> : <SampleBoard />}
          <p
            style={{
              fontSize: 16,
              color: 'rgba(245,238,227,0.5)',
              fontWeight: 300,
              margin: '44px 0 0',
            }}
          >
            Taps rotate weekly — the full bottle list lives in the{' '}
            <a href={withUtm(SITE.shop, 'tasting_room')} target="_blank" rel="noopener noreferrer">
              shop
            </a>
            .
          </p>
        </div>
      </section>

      {/* ── Hours + getting here ────────────────────────────────────────── */}
      <section className="hc-deep hc-section">
        <div className="hc-wrap hc-grid-2">
          <div>
            <p className="hc-eyebrow" style={{ marginBottom: 32 }}>
              Hours
            </p>
            <HoursRows />
          </div>

          <div>
            <p className="hc-eyebrow" style={{ marginBottom: 32 }}>
              Getting here
            </p>
            <a
              href={SITE.addressMapUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                fontFamily: 'var(--font-display), sans-serif',
                fontSize: 27,
                lineHeight: 1.4,
                display: 'block',
                marginBottom: 22,
              }}
            >
              405 HWY 90 West
              <br />
              Castroville, TX 78009
            </a>
            <p
              style={{
                fontSize: 17,
                lineHeight: 1.75,
                color: 'rgba(245,238,227,0.66)',
                fontWeight: 300,
                margin: '0 0 34px',
                maxWidth: '44ch',
              }}
            >
              Twenty minutes west of San Antonio on HWY 90. Free parking out front.
              Look for the longhorn.
            </p>
            <div className="flex flex-wrap" style={{ gap: 14 }}>
              <a
                href={SITE.addressMapUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hc-btn hc-btn--accent"
              >
                Get directions
              </a>
              <a
                href={SITE.phoneHref}
                className="hc-btn hc-btn--outline"
                style={{ whiteSpace: 'nowrap' }}
              >
                {SITE.phone}
              </a>
            </div>
          </div>
        </div>
      </section>

      <section className="hc-tiles">
        {STRIP.map(([src, alt]) => (
          <Photo key={src} src={src} alt={alt} height={300} sizes="25vw" className="hc-img--md" />
        ))}
      </section>
    </>
  )
}

const NAME_STYLE = { fontFamily: 'var(--font-display), sans-serif', fontSize: 24, margin: '22px 0 8px' }
const NOTE_STYLE = { fontSize: 15.5, color: 'rgba(245,238,227,0.58)', fontWeight: 300 }

/** The taps as they are right now, from /admin/taps. */
function TapBoard({ taps }: { taps: PublicTap[] }) {
  if (taps.length === 0) {
    return <p className="hc-lede">We&rsquo;re changing kegs right now. Stop in and ask what&rsquo;s next.</p>
  }
  return (
    <div className="hc-grid-4">
      {taps.map(({ number, name, note, imageUrl }) => (
        <div key={number}>
          <Photo
            src={imageUrl ?? '/brand/logo.png'}
            alt={imageUrl ? `${name} label` : ''}
            height={300}
            sizes="(max-width: 900px) 50vw, 25vw"
            className="hc-img--md"
            fit={imageUrl ? 'cover' : 'contain'}
            background="rgba(245,238,227,0.06)"
          />
          <div style={NAME_STYLE}>{name}</div>
          {note && <div style={NOTE_STYLE}>{note}</div>}
        </div>
      ))}
    </div>
  )
}

function SampleBoard() {
  return (
    <div className="hc-grid-4">
      {BOARD.map(([src, name, note]) => (
        <div key={name}>
          <Photo
            src={src}
            alt={`${name} cider`}
            height={400}
            sizes="(max-width: 900px) 50vw, 25vw"
            className="hc-img--md"
          />
          <div style={NAME_STYLE}>{name}</div>
          <div style={NOTE_STYLE}>{note}</div>
        </div>
      ))}
    </div>
  )
}
