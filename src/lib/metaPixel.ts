import { SITE } from '@/lib/siteInfo'
import { hostMatches } from '@/lib/outbound'

// Meta (Facebook) Pixel. Event parameters must never contain personal details:
// no names, emails, phone numbers or payment information.

export type MetaParams = Record<string, string | number | boolean | undefined>

type Fbq = {
  (...args: unknown[]): void
  callMethod?: (...args: unknown[]) => void
  queue: unknown[][]
  push: Fbq
  loaded: boolean
  version: string
  disablePushState?: boolean
  allowDuplicatePageViews?: boolean
}

declare global {
  interface Window {
    fbq?: Fbq
    _fbq?: Fbq
  }
}

const PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID ?? ''

const STANDARD_EVENTS = new Set([
  'PageView',
  'ViewContent',
  'Lead',
  'CompleteRegistration',
  'InitiateCheckout',
  'Purchase',
])

/** Load Meta's script and initialize the pixel, once per page load. */
function ensurePixel(): Fbq | null {
  if (typeof window === 'undefined' || !PIXEL_ID) return null
  if (window.fbq) return window.fbq

  // Meta's standard loader: calls queue here until fbevents.js takes over. If an
  // ad blocker stops the script, the queue is simply never read.
  const fbq = function (...args: unknown[]) {
    if (fbq.callMethod) fbq.callMethod(...args)
    else fbq.queue.push(args)
  } as Fbq
  fbq.queue = []
  fbq.push = fbq
  fbq.loaded = true
  fbq.version = '2.0'
  // Otherwise Meta sends its own PageView on every route change, which would
  // duplicate ours and also report member and admin pages.
  fbq.disablePushState = true
  // Without this Meta drops every PageView after the first until a full reload, so
  // moving between pages inside the site would not count.
  fbq.allowDuplicatePageViews = true
  window.fbq = fbq
  window._fbq = fbq

  const script = document.createElement('script')
  script.async = true
  script.src = 'https://connect.facebook.net/en_US/fbevents.js'
  document.head.appendChild(script)

  // Don't let Meta collect button text and page metadata by itself.
  fbq('set', 'autoConfig', false, PIXEL_ID)
  fbq('init', PIXEL_ID)
  return fbq
}

/**
 * Send an event to Meta. Does nothing when no pixel ID is configured.
 * `eventId` lets Meta drop repeats of the same conversion.
 */
export function trackMetaEvent(eventName: string, params: MetaParams = {}, eventId?: string) {
  try {
    const fbq = ensurePixel()
    if (!fbq) return
    const cleanParams = Object.fromEntries(Object.entries(params).filter(([, value]) => value !== undefined))
    const method = STANDARD_EVENTS.has(eventName) ? 'track' : 'trackCustom'
    if (eventId) fbq(method, eventName, cleanParams, { eventID: eventId })
    else fbq(method, eventName, cleanParams)
  } catch (err) {
    // Tracking must never break the page
    console.warn('[meta-pixel]', err)
  }
}

/** The click event a link stands for, judged by where it goes, or null if it isn't one we track. */
export function classifyLink(href: string, origin: string): { event: string; params: MetaParams } | null {
  let url: URL
  try {
    url = new URL(href, origin)
  } catch {
    return null
  }

  // Addresses and numbers stay out of the parameters.
  if (url.protocol === 'tel:') return { event: 'CallClick', params: {} }
  if (url.protocol === 'mailto:') return { event: 'EmailClick', params: {} }

  const host = url.hostname
  if (url.origin === origin) {
    if (url.pathname !== '/club' && url.pathname !== '/register') return null
    return { event: 'ClubJoinClick', params: { destination_path: url.pathname } }
  }
  if (host === 'maps.google.com' || host === 'maps.app.goo.gl' || (hostMatches(host, 'google.com') && url.pathname.startsWith('/maps'))) {
    const location =
      url.href === new URL(SITE.comfortMapUrl).href
        ? 'Holiday Orchard, Comfort'
        : url.href === new URL(SITE.addressMapUrl).href
          ? 'Castroville Tasting Room'
          : undefined
    return { event: 'DirectionsClick', params: { location_name: location, destination_domain: host } }
  }
  if (hostMatches(host, 'square.site')) return { event: 'ShopClick', params: { destination_domain: host } }
  if (hostMatches(host, 'ticketscandy.com')) {
    const slug = /^\/e\/([^/]+)/.exec(url.pathname)?.[1]
    return { event: 'TicketClick', params: { event_slug: slug, destination_domain: host } }
  }
  return null
}
