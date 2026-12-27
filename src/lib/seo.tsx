import { DAYS, todayInTexas, upcomingSpecials, type DayHours, type SiteHours } from '@/lib/hours'
import { SITE } from '@/lib/siteInfo'

/** Canonical origin for the public site. Used for canonical URLs, OG tags, sitemap. */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ?? 'https://www.hillcountryciderhouse.com'
).replace(/\/$/, '')

// ─── Opening hours → schema.org format ────────────────────────────────────────

function openingHoursSpecification(hours: SiteHours) {
  // Google reads midnight to midnight as closed
  const times = (h: DayHours) => ({
    '@type': 'OpeningHoursSpecification',
    opens: h?.open ?? '00:00',
    closes: h?.close ?? '00:00',
  })
  return [
    ...DAYS.map((d) => ({ ...times(hours.weekly[d]), dayOfWeek: d[0].toUpperCase() + d.slice(1) })),
    ...upcomingSpecials(hours, todayInTexas()).map((s) => ({
      ...times(s.hours),
      validFrom: s.date,
      validThrough: s.date,
    })),
  ]
}

const SAME_AS = [SITE.instagram, SITE.facebook, SITE.shop]

/**
 * Winery is schema.org's closest published type for a cidery tasting room — it
 * is a FoodEstablishment subtype, which is what earns the hours/price/rating
 * treatment in local results. `additionalType` keeps the cidery meaning explicit.
 */
export function localBusinessSchema(hours: SiteHours) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Winery',
    '@id': `${SITE_URL}/#tasting-room`,
    additionalType: 'https://en.wikipedia.org/wiki/Cider_house',
    name: SITE.name,
    description:
      'Small batch hard cider made in Texas. Tasting room in Castroville on HWY 90, twenty minutes from San Antonio — eight ciders on tap, twenty-plus in bottle, family friendly.',
    url: SITE_URL,
    telephone: SITE.phoneHref.replace('tel:', ''),
    email: SITE.email,
    priceRange: '$$',
    servesCuisine: 'Hard cider',
    image: [`${SITE_URL}/photos/hero-black-bart.webp`, `${SITE_URL}/brand/storefront.jpg`],
    logo: `${SITE_URL}/brand/logo.png`,
    address: {
      '@type': 'PostalAddress',
      streetAddress: '405 HWY 90 West',
      addressLocality: 'Castroville',
      addressRegion: 'TX',
      postalCode: '78009',
      addressCountry: 'US',
    },
    hasMap: SITE.addressMapUrl,
    openingHoursSpecification: openingHoursSpecification(hours),
    sameAs: SAME_AS,
    areaServed: [
      { '@type': 'City', name: 'San Antonio' },
      { '@type': 'City', name: 'Castroville' },
      { '@type': 'City', name: 'Hondo' },
      { '@type': 'City', name: 'Boerne' },
      { '@type': 'City', name: 'Comfort' },
    ],
    amenityFeature: [
      { '@type': 'LocationFeatureSpecification', name: 'Family friendly', value: true },
      { '@type': 'LocationFeatureSpecification', name: 'Free tastings', value: true },
      { '@type': 'LocationFeatureSpecification', name: 'Non-alcoholic option', value: true },
    ],
  }
}

/** The Comfort venue is a separate physical place with its own address. */
export function comfortVenueSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Winery',
    '@id': `${SITE_URL}/saturdays-in-comfort#venue`,
    name: 'Holiday Orchard at Hill Country Cider House',
    description:
      'Private cider tastings on twenty acres in Comfort, Texas. One group at a time, ninety minutes, five to seven ciders.',
    url: `${SITE_URL}/saturdays-in-comfort`,
    telephone: SITE.phoneHref.replace('tel:', ''),
    email: SITE.email,
    priceRange: '$$$',
    parentOrganization: { '@type': 'Organization', name: SITE.name, url: SITE_URL },
    address: {
      '@type': 'PostalAddress',
      streetAddress: '130 Holiday Road',
      addressLocality: 'Comfort',
      addressRegion: 'TX',
      postalCode: '78013',
      addressCountry: 'US',
    },
    hasMap: SITE.comfortMapUrl,
    sameAs: SAME_AS,
  }
}

export function organizationSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': `${SITE_URL}/#organization`,
    name: SITE.name,
    url: SITE_URL,
    logo: `${SITE_URL}/brand/logo.png`,
    email: SITE.email,
    telephone: SITE.phoneHref.replace('tel:', ''),
    foundingDate: '2020',
    sameAs: SAME_AS,
  }
}

/** Marks up a Q&A list so it can win an expandable FAQ result. */
export function faqSchema(items: Array<[string, string]>) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map(([question, answer]) => ({
      '@type': 'Question',
      name: question,
      acceptedAnswer: { '@type': 'Answer', text: answer },
    })),
  }
}

/** Renders JSON-LD. `<` is escaped because special dates can carry a typed note. */
export function JsonLd({ data }: { data: Record<string, unknown> }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }}
    />
  )
}
