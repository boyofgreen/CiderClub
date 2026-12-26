/** Hosts whose links from the site carry UTM tags, with the campaign name used for each. */
const CAMPAIGNS: Array<[host: string, campaign: string]> = [
  ['square.site', 'shop'],
  ['ticketscandy.com', 'tickets'],
]

export function hostMatches(hostname: string, domain: string): boolean {
  return hostname === domain || hostname.endsWith(`.${domain}`)
}

/**
 * Tag a shop or ticket link so Square and TicketsCandy reports can tell visits
 * came from the website. `placement` says which part of the site. Other links,
 * and UTM values already on the link, are left alone.
 */
export function withUtm(href: string, placement: string): string {
  let url: URL
  try {
    url = new URL(href)
  } catch {
    return href
  }
  const campaign = CAMPAIGNS.find(([host]) => hostMatches(url.hostname, host))?.[1]
  if (!campaign) return href

  const tags = { utm_source: 'website', utm_medium: 'referral', utm_campaign: campaign, utm_content: placement }
  for (const [key, value] of Object.entries(tags)) {
    if (!url.searchParams.has(key)) url.searchParams.set(key, value)
  }
  return url.toString()
}
