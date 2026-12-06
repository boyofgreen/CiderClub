'use client'

import { useEffect, useState } from 'react'
import { Monitor, Smartphone } from 'lucide-react'

/** The email as recipients will see it, rendered by the server, at desktop or phone width. */
export function EmailPreview({ bodyMarkdown, audience }: { bodyMarkdown: string; audience: string }) {
  const [html, setHtml] = useState<string>('')
  const [phone, setPhone] = useState(false)

  useEffect(() => {
    const t = setTimeout(() => {
      fetch('/api/admin/email-preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bodyMarkdown, audience }),
      })
        .then((r) => r.json())
        .then((d) => setHtml(d.html ?? ''))
        .catch(() => setHtml('<p style="padding:20px">Preview unavailable.</p>'))
    }, 250)
    return () => clearTimeout(t)
  }, [bodyMarkdown, audience])

  const tab = (on: boolean) =>
    `flex items-center gap-1 px-2 py-1 text-xs ${on ? 'text-terracotta font-medium' : 'text-stone-400 hover:text-stone-600'}`

  return (
    <div className="border" style={{ borderColor: 'var(--rule)' }}>
      <div className="flex justify-end gap-1 border-b px-2 py-1" style={{ borderColor: 'var(--rule)' }}>
        <button type="button" className={tab(!phone)} onClick={() => setPhone(false)}>
          <Monitor className="h-3.5 w-3.5" /> Desktop
        </button>
        <button type="button" className={tab(phone)} onClick={() => setPhone(true)}>
          <Smartphone className="h-3.5 w-3.5" /> Phone
        </button>
      </div>
      <div className="flex justify-center bg-stone-100">
        <iframe
          title="Email preview"
          srcDoc={html}
          sandbox=""
          style={{ width: phone ? 390 : '100%', height: 640, border: 0, background: '#efe6cf' }}
        />
      </div>
    </div>
  )
}
