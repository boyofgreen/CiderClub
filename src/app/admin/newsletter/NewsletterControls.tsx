'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { RefreshCw } from 'lucide-react'
import { Alert } from '@/components/ui/Alert'

export function SyncButton() {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function sync() {
    setBusy(true)
    setResult(null)
    setError(null)
    const res = await fetch('/api/admin/newsletter/sync', { method: 'POST' })
    const d = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) {
      setError(d.error ?? 'Sync failed.')
      return
    }
    const parts = [
      `${d.inSquare} subscribers in Square`,
      d.added ? `${d.added} added` : null,
      d.removed ? `${d.removed} removed` : null,
      d.skipped ? `${d.skipped} couldn't be added (see Problems)` : null,
      d.unsubscribedSinceLastSync ? `${d.unsubscribedSinceLastSync} unsubscribed` : null,
      `${d.receiving} on the list`,
    ].filter(Boolean)
    setResult(`Synced: ${parts.join(' · ')}.`)
    router.refresh()
  }

  return (
    <div className="flex flex-col items-end gap-2">
      <button onClick={sync} disabled={busy} className="btn-primary flex items-center gap-1.5 text-sm disabled:opacity-60">
        <RefreshCw className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} />
        {busy ? 'Syncing… (the first sync takes a minute or two)' : 'Sync from Square'}
      </button>
      {result && <Alert type="success" message={result} className="max-w-md text-xs" />}
      {error && <Alert type="error" message={error} className="max-w-md text-xs" />}
    </div>
  )
}

export function ContactToggle({ id, unsubscribed, email }: { id: string; unsubscribed: boolean; email: string }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)

  async function toggle() {
    const msg = unsubscribed
      ? `Put ${email} back on the newsletter? Only do this if they asked to rejoin.`
      : `Take ${email} off the newsletter? They won't get it again unless you put them back.`
    if (!window.confirm(msg)) return
    setBusy(true)
    const res = await fetch(`/api/admin/newsletter/contacts/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ unsubscribed: !unsubscribed }),
    })
    setBusy(false)
    if (res.ok) router.refresh()
    else window.alert((await res.json().catch(() => ({}))).error ?? 'Update failed.')
  }

  return (
    <button onClick={toggle} disabled={busy} className="text-xs text-stone-400 underline hover:text-terracotta">
      {busy ? '…' : unsubscribed ? 'Resubscribe' : 'Unsubscribe'}
    </button>
  )
}
