'use client'

import { useEffect, useRef } from 'react'
import { trackMetaEvent } from '@/lib/metaPixel'

/** Put on a key page to send one Meta `ViewContent` each time the page is opened. */
export function MetaViewContent({ name, category }: { name: string; category: string }) {
  const sent = useRef(false)

  useEffect(() => {
    // React Strict Mode runs effects twice in development
    if (sent.current) return
    sent.current = true
    trackMetaEvent('ViewContent', {
      content_name: name,
      content_category: category,
      page_path: window.location.pathname,
    })
  }, [name, category])

  return null
}
