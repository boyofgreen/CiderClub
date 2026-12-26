'use client'

import { useEffect, useRef } from 'react'
import { usePathname } from 'next/navigation'
import { TRACKED_PATHS } from '@/lib/siteInfo'
import { classifyLink, trackMetaEvent } from '@/lib/metaPixel'

// Public pages only: member and admin pages have private ids in their URLs, and
// Meta's script reports the page URL with every event.
const TRACKED = new Set<string>(TRACKED_PATHS)

/** Where on the page a link sits. `data-cta-location` on the link or a parent wins. */
function ctaLocation(link: Element): string {
  const marked = link.closest<HTMLElement>('[data-cta-location]')?.dataset.ctaLocation
  if (marked) return marked
  if (link.closest('.hc-menu')) return 'mobile_menu'
  if (link.closest('header')) return 'header'
  if (link.closest('footer')) return 'footer'
  if (link.closest('.hc-hero')) return 'hero'
  return 'body'
}

/**
 * Meta Pixel page views and link clicks for the whole site. Clicks are caught by
 * one listener that reads where the link goes, so new links are covered without
 * extra code. On a link, `data-meta-event` picks a different event, and
 * `data-meta-plan-name` / `data-meta-event-name` add detail.
 */
export function MetaPixel() {
  const pathname = usePathname()
  const lastPath = useRef<string | null>(null)

  useEffect(() => {
    // React Strict Mode runs effects twice in development
    if (lastPath.current === pathname) return
    lastPath.current = pathname
    if (TRACKED.has(pathname)) trackMetaEvent('PageView')
  }, [pathname])

  useEffect(() => {
    if (!TRACKED.has(pathname)) return

    function onClick(e: MouseEvent) {
      // auxclick also covers right-clicks; only a middle-click opens the link
      if (e.type === 'auxclick' && e.button !== 1) return
      const link = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[href]') : null
      if (!link) return

      const match = classifyLink(link.href, window.location.origin)
      const event = link.dataset.metaEvent ?? match?.event
      if (!event) return
      trackMetaEvent(event, {
        page_path: pathname,
        cta_location: ctaLocation(link),
        ...match?.params,
        plan_name: link.dataset.metaPlanName,
        event_name: link.dataset.metaEventName,
      })
    }

    // Capture phase: runs before a click handler can remove the link (mobile menu)
    document.addEventListener('click', onClick, true)
    document.addEventListener('auxclick', onClick, true)
    return () => {
      document.removeEventListener('click', onClick, true)
      document.removeEventListener('auxclick', onClick, true)
    }
  }, [pathname])

  return null
}
