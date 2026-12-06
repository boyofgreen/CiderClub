'use client'

import { useEffect, useRef, useState } from 'react'
import { ImagePlus, Columns2, MousePointerClick, MessageSquareQuote, AlignCenter, X } from 'lucide-react'
import { compressImage } from '@/lib/imageClient'

type Uploaded = { id: string; url: string; width: number; height: number; filename: string | null }

// Snippets for the ::: layout blocks (see src/lib/markdown.ts)
const SNIPPETS = {
  columns: '\n:::columns\n![Photo](https://…)\n|||\n### Heading\nA few lines about it.\n:::\n',
  button: '\n:::button\n[Button text](https://…)\n:::\n',
  callout: '\n:::callout\n**Heads up:** something worth highlighting.\n:::\n',
  center: '\n:::center\nCentered text.\n:::\n',
}

/**
 * Buttons above the campaign body: upload or reuse an image, and drop in the
 * layout blocks. Inserts at the cursor in the textarea with id `textareaId`.
 */
export function EmailEditorToolbar({
  textareaId,
  value,
  onChange,
}: {
  textareaId: string
  value: string
  onChange: (next: string) => void
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [library, setLibrary] = useState<Uploaded[] | null>(null)
  const [showLibrary, setShowLibrary] = useState(false)

  function insert(snippet: string) {
    const el = document.getElementById(textareaId) as HTMLTextAreaElement | null
    const start = el?.selectionStart ?? value.length
    const end = el?.selectionEnd ?? value.length
    const next = value.slice(0, start) + snippet + value.slice(end)
    onChange(next)
    // put the cursor after what we inserted
    requestAnimationFrame(() => {
      if (!el) return
      el.focus()
      el.selectionStart = el.selectionEnd = start + snippet.length
    })
  }

  const imageMarkdown = (url: string, alt: string) => `\n![${alt.replace(/[\[\]]/g, '')}](${url})\n`

  async function upload(file: File | undefined) {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setError('Choose an image file (JPEG or PNG).')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const { base64 } = await compressImage(file, 2400, true)
      const res = await fetch('/api/admin/email-images', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: base64, filename: file.name }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok) {
        const alt = file.name.replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ')
        insert(imageMarkdown(data.url, alt))
        setLibrary(null) // refresh next time it's opened
      } else {
        setError(data.error ?? 'Upload failed.')
      }
    } catch {
      setError("Couldn't read that image. Try a JPEG or PNG.")
    }
    setBusy(false)
    if (fileRef.current) fileRef.current.value = ''
  }

  useEffect(() => {
    if (!showLibrary || library) return
    fetch('/api/admin/email-images')
      .then((r) => r.json())
      .then((d) => setLibrary(d.images ?? []))
      .catch(() => setLibrary([]))
  }, [showLibrary, library])

  const btn =
    'flex items-center gap-1.5 border px-2.5 py-1.5 text-xs font-medium text-stone-600 hover:text-terracotta hover:bg-white disabled:opacity-50'
  const border = { borderColor: 'var(--rule)' }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        <button type="button" className={btn} style={border} disabled={busy} onClick={() => fileRef.current?.click()}>
          <ImagePlus className="h-3.5 w-3.5" /> {busy ? 'Uploading…' : 'Upload image'}
        </button>
        <button type="button" className={btn} style={border} onClick={() => setShowLibrary(!showLibrary)}>
          Past images
        </button>
        <span className="mx-1 self-center text-stone-300">|</span>
        <button type="button" className={btn} style={border} onClick={() => insert(SNIPPETS.columns)}>
          <Columns2 className="h-3.5 w-3.5" /> Two columns
        </button>
        <button type="button" className={btn} style={border} onClick={() => insert(SNIPPETS.button)}>
          <MousePointerClick className="h-3.5 w-3.5" /> Button
        </button>
        <button type="button" className={btn} style={border} onClick={() => insert(SNIPPETS.callout)}>
          <MessageSquareQuote className="h-3.5 w-3.5" /> Callout box
        </button>
        <button type="button" className={btn} style={border} onClick={() => insert(SNIPPETS.center)}>
          <AlignCenter className="h-3.5 w-3.5" /> Centered
        </button>
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
      </div>

      {error && <p className="text-xs text-red-600">{error}</p>}

      {showLibrary && (
        <div className="border p-3" style={{ ...border, backgroundColor: 'var(--cream)' }}>
          <div className="mb-2 flex items-center justify-between">
            <p className="text-xs font-medium text-stone-600">Click an image to insert it</p>
            <button type="button" onClick={() => setShowLibrary(false)} aria-label="Close">
              <X className="h-4 w-4 text-stone-400" />
            </button>
          </div>
          {!library ? (
            <p className="text-xs text-stone-400">Loading…</p>
          ) : library.length === 0 ? (
            <p className="text-xs text-stone-400">No images uploaded yet.</p>
          ) : (
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
              {library.map((img) => (
                <button
                  key={img.id}
                  type="button"
                  title={img.filename ?? ''}
                  onClick={() => {
                    insert(imageMarkdown(img.url, img.filename?.replace(/\.[a-z0-9]+$/i, '') ?? 'Photo'))
                    setShowLibrary(false)
                  }}
                  className="aspect-square overflow-hidden border bg-white hover:opacity-80"
                  style={border}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={img.url} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
