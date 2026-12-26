import Link from 'next/link'
import Image from 'next/image'
import { headers } from 'next/headers'
import { prisma } from '@/lib/prisma'
import { SiteNav } from '@/components/site/SiteNav'
import { SiteFooter } from '@/components/site/SiteFooter'
import { Hero } from '@/components/site/Hero'
import { Photo } from '@/components/site/Photo'
import { MetaViewContent } from '@/components/MetaViewContent'

export const metadata = {
  // Absolute: this page sits outside the (site) group, so the root layout's
  // "%s | Cider Club" template would otherwise render "Cider Club | Cider Club".
  title: { absolute: 'Cider Club — Hill Country Cider House' },
  description:
    "Four times a year we set aside a small batch of our best ciders for the people who make this place feel like home. Three tiers, member pricing, and open-bar pickup parties.",
}

// Tier copy is final per the design handoff; the DB supplies only the plan id
// the Saddle Up link needs.
const TIER_COPY = [
  {
    level: 'Level I',
    name: 'The Pickers',
    bottles: 3,
    blurb: 'A fine place to start — three of our best, hand-picked.',
    perks: [
      '10% off club purchase bottles',
      '5% off every day',
      'One free pour each visit',
      'Open-bar pickup party',
    ],
  },
  {
    level: 'Level II',
    name: 'The Pressers',
    bottles: 6,
    featured: true,
    blurb: 'Our most-loved tier — six bottles, open bar, and a front-row seat.',
    perks: [
      '15% off club purchase bottles',
      '5% off every day',
      'Free pour for you + a guest',
      'Open-bar pickup party',
      'Early access to new releases',
    ],
  },
  {
    level: 'Level III',
    name: 'Cellar Crew',
    bottles: 9,
    blurb: 'For the devoted — nine bottles and first pick of every batch.',
    perks: [
      '20% off club purchase bottles',
      '10% off every day',
      'Free pour for you + a guest',
      'First access to limited releases',
      'Free barrel-room reservation',
    ],
  },
]

const STEPS: Array<[string, string, string]> = [
  ['I.', 'Saddle Up', 'Pick your tier, tell us a bit about yourself, drop a card on file. Two minutes.'],
  ['II.', 'We Holler', 'When the new quarter opens, you get an email with a personal link to your order.'],
  ['III.', 'Pick Your Bottles', 'Swap in your favorites, or keep our picks. Your call, always.'],
  ['IV.', 'Come On Down', "Pick up at the quarterly party or whenever you're ready. We charge the card on file."],
]

type LineupBottle = { name: string; img: string | null; fit: 'cover' | 'contain' }

// Shown only if no quarter or products are set up. Each name matches its photo.
const LINEUP_FALLBACK: LineupBottle[] = [
  { name: 'The Pinkerton', img: '/photos/bottle-pinkerton.webp', fit: 'cover' },
  { name: 'Blueberry Buckle', img: '/photos/bottle-blueberry.webp', fit: 'cover' },
  { name: 'Peach Perfect', img: '/photos/bottle-peach.webp', fit: 'cover' },
  { name: 'Marvelous Manzana', img: '/brand/manzana.jpg', fit: 'cover' },
]

const IMG_KEYWORDS: Array<[string, string]> = [
  ['pinkerton', '/photos/bottle-pinkerton.webp'],
  ['blueberry', '/photos/bottle-blueberry.webp'],
  ['peach', '/photos/bottle-peach.webp'],
  ['grenadine', '/photos/bottle-grenadine.webp'],
  ['manzana', '/brand/manzana.jpg'],
  ['marvelous', '/brand/manzana.jpg'],
  ['cherry', '/brand/cherry.jpg'],
  ['pineapple', '/brand/pineapple.jpg'],
  ['lemon', '/brand/lemongrass.jpg'],
  ['lush', '/brand/lemongrass.jpg'],
]

/** Image hosts next/image is allowed to load (see next.config) */
const isDisplayableUrl = (url: string) =>
  url.startsWith('/') || url.startsWith('https://items-images-production.s3.us-west-2.amazonaws.com/')

/** Season to call a quarter by, from the month it starts. */
function seasonName(startsAt: Date): string {
  const month = startsAt.getUTCMonth() // 0 = January
  if (month >= 10) return 'Holiday'
  if (month <= 1) return 'Winter'
  if (month <= 4) return 'Spring'
  if (month <= 7) return 'Summer'
  return 'Fall'
}

/**
 * The quarter whose ciders the lineup shows: the most recent one that has
 * started (not one set up ahead of time) and has products picked.
 */
async function getCurrentLineup() {
  const quarter = await prisma.quarter.findFirst({
    where: {
      startsAt: { lte: new Date() },
      status: { notIn: ['CANCELLED', 'ARCHIVED'] },
      products: { some: { product: { isActive: true } } },
    },
    orderBy: { startsAt: 'desc' },
    include: {
      products: {
        where: { product: { isActive: true } },
        include: { product: true },
        orderBy: { sortOrder: 'asc' },
        take: 4,
      },
    },
  })
  if (!quarter) return null
  const yy = String(quarter.startsAt.getUTCFullYear()).slice(2)
  return {
    // The name set on the quarter in the admin wins, e.g. "Holiday 2026"
    title: quarter.name?.trim() || `${seasonName(quarter.startsAt)} ’${yy}`,
    products: quarter.products.map((qp) => qp.product),
  }
}

async function getPageData() {
  try {
    const [plans, current, memberCount] = await Promise.all([
      prisma.plan.findMany({ where: { isActive: true }, orderBy: { sortOrder: 'asc' } }),
      getCurrentLineup(),
      prisma.member.count({ where: { status: 'ACTIVE' } }),
    ])
    // No quarter set up yet: fall back to the first few active ciders
    const products =
      current?.products ??
      (await prisma.product.findMany({ where: { isActive: true }, orderBy: { sortOrder: 'asc' }, take: 4 }))
    return { plans, products, memberCount, lineupTitle: current?.title ?? null }
  } catch {
    return { plans: [], products: [], memberCount: 0, lineupTitle: null }
  }
}

/**
 * Where the wordmark should link. On the club.* subdomain "/" is rewritten back
 * to this page, so send visitors to the main site instead of a dead click.
 */
function mainSiteHref(host: string | null): string {
  const h = (host ?? '').toLowerCase().split(':')[0]
  if (!h.startsWith('club.')) return '/'
  const root = h.slice('club.'.length)
  return root.includes('.') ? `https://www.${root}` : '/'
}

export default async function ClubPage() {
  const { plans, products, memberCount, lineupTitle } = await getPageData()
  const homeHref = mainSiteHref(headers().get('host'))

  // Each cider gets its own picture: our styled bottle photo if we have one,
  // otherwise its image from Square (usually the label, shown whole rather
  // than cropped). Never another cider's photo.
  const lineup: LineupBottle[] =
    products.length > 0
      ? products.map((p) => {
          const lower = p.name.toLowerCase()
          const photo = IMG_KEYWORDS.find(([k]) => lower.includes(k))?.[1]
          if (photo) return { name: p.name, img: photo, fit: 'cover' }
          if (p.imageUrl && isDisplayableUrl(p.imageUrl)) return { name: p.name, img: p.imageUrl, fit: 'contain' }
          return { name: p.name, img: null, fit: 'contain' }
        })
      : LINEUP_FALLBACK

  const stats: Array<[string, string]> = [
    [memberCount > 0 ? String(memberCount) : '64', 'Members'],
    ['26', 'Ciders & counting'],
    ['4×', 'Pickup parties / yr'],
    ['20%', 'Off bottles, up to'],
  ]

  return (
    <div className="hc-theme flex min-h-screen flex-col">
      <MetaViewContent name="Cider Club" category="Club" />
      <SiteNav homeHref={homeHref} />

      <main className="flex-1">
        <Hero
          src="/brand/party.jpg"
          alt="A club pickup party at the cider house"
          vh={92}
          minHeight={560}
          objectPosition="50% 28%"
          scrimV="linear-gradient(180deg,rgba(20,16,12,0.6) 0%,rgba(20,16,12,0.38) 32%,rgba(20,16,12,0.86) 72%,rgba(20,16,12,0.97) 100%)"
          scrimH="linear-gradient(90deg,rgba(20,16,12,0.78) 0%,rgba(20,16,12,0.3) 56%,rgba(20,16,12,0) 100%)"
        >
          <p className="hc-eyebrow">A quarterly cider club</p>
          <h1
            className="hc-display hc-h1--xl"
            style={{
              fontSize: 'clamp(44px,7.6vw,124px)',
              lineHeight: 0.93,
              letterSpacing: '-0.045em',
              maxWidth: '14ch',
            }}
          >
            Pull up a chair. You&rsquo;re family now
          </h1>
          <p
            style={{
              fontSize: 19,
              lineHeight: 1.65,
              color: 'rgba(245,238,227,0.8)',
              maxWidth: '54ch',
              margin: '28px 0 38px',
              fontWeight: 300,
            }}
          >
            Four times a year we set aside a small batch of our best ciders for the people who make
            this place feel like home. Pick the bottles you love. Bring a friend. We&rsquo;ll keep
            the porch light on.
          </p>
          <Link href="/register" className="hc-btn hc-btn--accent">
            Join the club
          </Link>
        </Hero>

        {/* ── Stats ─────────────────────────────────────────────────────── */}
        <section className="hc-bone" style={{ padding: '90px 0' }}>
          <div className="hc-wrap">
            <div
              className="hc-grid-4"
              style={{ gap: 1, background: 'var(--hc-hairline-light)' }}
            >
              {stats.map(([value, label], i) => (
                <div
                  key={label}
                  style={{
                    background: 'var(--hc-bone)',
                    padding: i === 0 ? '8px 24px 8px 0' : '8px 24px',
                  }}
                >
                  <div
                    style={{
                      fontFamily: 'var(--font-display), sans-serif',
                      fontSize: 52,
                      lineHeight: 1,
                      letterSpacing: '-0.04em',
                    }}
                  >
                    {value}
                  </div>
                  <div className="hc-label" style={{ marginTop: 10 }}>
                    {label}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── How it works ──────────────────────────────────────────────── */}
        <section className="hc-dark hc-section">
          <div className="hc-wrap">
            <p className="hc-eyebrow" style={{ marginBottom: 24 }}>
              How it works
            </p>
            <h2
              className="hc-display"
              style={{ fontSize: 'clamp(34px,4.2vw,62px)', margin: '0 0 64px' }}
            >
              Four seasons, four good reasons
            </h2>
            <div className="hc-grid-4" style={{ gap: 1, background: 'var(--hc-hairline)' }}>
              {STEPS.map(([numeral, title, body], i) => (
                <div
                  key={numeral}
                  style={{
                    background: 'var(--hc-ink)',
                    padding: i === 0 ? '36px 28px 36px 0' : '36px 28px',
                  }}
                >
                  <div
                    style={{
                      fontSize: 14,
                      color: 'rgba(245,238,227,0.6)',
                      letterSpacing: '0.04em',
                      fontWeight: 500,
                      marginBottom: 24,
                    }}
                  >
                    {numeral}
                  </div>
                  <h3
                    className="hc-display"
                    style={{ fontSize: 24, letterSpacing: '-0.03em', margin: '0 0 12px' }}
                  >
                    {title}
                  </h3>
                  <p
                    style={{
                      fontSize: 16,
                      lineHeight: 1.7,
                      color: 'rgba(245,238,227,0.6)',
                      fontWeight: 300,
                      margin: 0,
                    }}
                  >
                    {body}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── Tiers ─────────────────────────────────────────────────────── */}
        <section className="hc-deep hc-section">
          <div className="hc-wrap">
            <div className="hc-section-head" style={{ marginBottom: 56 }}>
              <div>
                <p className="hc-eyebrow" style={{ marginBottom: 24 }}>
                  Three tiers
                </p>
                <h2 className="hc-display" style={{ fontSize: 'clamp(34px,4.2vw,62px)' }}>
                  Choose your seat at the table
                </h2>
              </div>
              <p
                style={{
                  fontSize: 16.5,
                  lineHeight: 1.7,
                  color: 'rgba(245,238,227,0.6)',
                  maxWidth: '32ch',
                  fontWeight: 300,
                  margin: 0,
                }}
              >
                Billed quarterly when you pick up. Pause whenever. Cancel any time, no hard feelings.
              </p>
            </div>

            <div className="hc-grid-3" style={{ gap: 24 }}>
              {TIER_COPY.map((tier, i) => {
                const plan = plans[i] ?? null
                const featured = !!tier.featured
                return (
                  <div
                    key={tier.level}
                    style={{
                      border: `1px solid ${featured ? 'var(--hc-accent)' : 'rgba(245,238,227,0.18)'}`,
                      background: featured ? 'rgba(185,162,106,0.06)' : undefined,
                      padding: '44px 36px',
                      display: 'flex',
                      flexDirection: 'column',
                      position: 'relative',
                    }}
                  >
                    {featured && (
                      <div
                        style={{
                          position: 'absolute',
                          top: -1,
                          right: -1,
                          background: 'var(--hc-accent)',
                          color: 'var(--hc-on-accent)',
                          fontSize: 13,
                          fontWeight: 500,
                          padding: '8px 16px',
                        }}
                      >
                        Most picked
                      </div>
                    )}

                    <div
                      style={{
                        fontSize: 14,
                        color: 'rgba(245,238,227,0.6)',
                        marginBottom: 16,
                      }}
                    >
                      {tier.level}
                    </div>
                    <h3
                      className="hc-display"
                      style={{ fontSize: 32, letterSpacing: '-0.035em', margin: '0 0 8px' }}
                    >
                      {tier.name}
                    </h3>
                    <div
                      style={{
                        fontSize: 15,
                        color: 'rgba(245,238,227,0.8)',
                        fontWeight: 500,
                        marginBottom: 28,
                      }}
                    >
                      {tier.bottles} bottles · every quarter
                    </div>
                    <p
                      style={{
                        fontSize: 17,
                        lineHeight: 1.7,
                        color: 'rgba(245,238,227,0.7)',
                        fontWeight: 300,
                        margin: '0 0 28px',
                      }}
                    >
                      {tier.blurb}
                    </p>

                    <div className="hc-rows" style={{ marginBottom: 32 }}>
                      {tier.perks.map((perk) => (
                        <div
                          key={perk}
                          style={{
                            padding: '14px 0',
                            fontSize: 16,
                            color: 'rgba(245,238,227,0.82)',
                          }}
                        >
                          {perk}
                        </div>
                      ))}
                    </div>

                    <Link
                      href={plan ? `/register?plan=${plan.id}` : '/register'}
                      data-meta-plan-name={tier.name}
                      data-cta-location="tiers"
                      className={`hc-btn ${featured ? 'hc-btn--accent' : 'hc-btn--outline'}`}
                      style={{ marginTop: 'auto', padding: '17px 28px' }}
                    >
                      Saddle up
                    </Link>
                  </div>
                )
              })}
            </div>

            <p
              style={{
                fontSize: 16,
                color: 'rgba(245,238,227,0.55)',
                fontWeight: 300,
                margin: '36px 0 0',
              }}
            >
              Already a member?{' '}
              <Link href="/magic/request" style={{ color: 'var(--hc-accent)', fontWeight: 500 }}>
                Get your access link →
              </Link>
            </p>
          </div>
        </section>

        {/* ── Lineup ────────────────────────────────────────────────────── */}
        <section id="lineup" className="hc-dark hc-section">
          <div className="hc-wrap">
            <p className="hc-eyebrow" style={{ marginBottom: 24 }}>
              This quarter&rsquo;s pour
            </p>
            <h2
              className="hc-display"
              style={{ fontSize: 'clamp(34px,4.2vw,62px)', margin: '0 0 20px' }}
            >
              {lineupTitle ? `${lineupTitle} lineup` : 'The current lineup'}
            </h2>
            <p
              style={{
                fontSize: 17,
                lineHeight: 1.7,
                color: 'rgba(245,238,227,0.6)',
                fontWeight: 300,
                margin: '0 0 52px',
                maxWidth: '56ch',
              }}
            >
              Members can mix any combination from the lineup — defaults are set, but the choice is
              always yours.
            </p>
            <div className="hc-grid-4" style={{ gap: 24 }}>
              {lineup.map((bottle) => (
                <div key={bottle.name}>
                  {bottle.img ? (
                    <Photo
                      src={bottle.img}
                      alt={`${bottle.name} cider`}
                      height={400}
                      sizes="(max-width: 900px) 50vw, 25vw"
                      className="hc-img--md"
                      fit={bottle.fit}
                      background={bottle.fit === 'contain' ? 'var(--hc-deep)' : undefined}
                    />
                  ) : (
                    // No picture for this cider yet: a plain tile with the house mark
                    <div
                      className="hc-img--md flex items-center justify-center"
                      style={{ height: 400, background: 'var(--hc-deep)' }}
                    >
                      <Image src="/brand/logo.png" alt="" width={120} height={120} style={{ opacity: 0.5, height: 'auto' }} />
                    </div>
                  )}
                  <div
                    style={{
                      fontFamily: 'var(--font-display), sans-serif',
                      fontSize: 23,
                      letterSpacing: '-0.03em',
                      margin: '20px 0 0',
                    }}
                  >
                    {bottle.name}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── Founder ───────────────────────────────────────────────────── */}
        <section className="hc-bone hc-section">
          <div className="hc-wrap hc-wrap--tight" style={{ textAlign: 'center' }}>
            <p
              className="hc-display"
              style={{
                fontWeight: 500,
                fontSize: 'clamp(26px,3.2vw,42px)',
                lineHeight: 1.22,
                letterSpacing: '-0.035em',
                margin: '0 0 32px',
              }}
            >
              &ldquo;We started with a folding table and one cider. Five years on, this club is how
              we say thank you to the folks who make our cider part of their lives.&rdquo;
            </p>
            <div
              style={{
                fontSize: 15,
                color: 'var(--hc-light-body)',
                fontWeight: 500,
              }}
            >
              JB · Founder
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}
