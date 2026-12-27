'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'

/** Who gets the email when a tap is kicked. */
export function TapRecipients({ saved }: { saved: string }) {
  const router = useRouter()
  const [emails, setEmails] = useState(saved)
  const [saving, setSaving] = useState(false)
  const [result, setResult] = useState<{ type: 'success' | 'error'; message: string } | null>(null)

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setResult(null)
    try {
      const res = await fetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tapNotifyEmails: emails }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok) {
        setEmails(data.settings.tapNotifyEmails)
        setResult({ type: 'success', message: 'Saved.' })
        router.refresh()
      } else {
        setResult({ type: 'error', message: data.error ?? 'Could not save. Try again.' })
      }
    } catch {
      setResult({ type: 'error', message: 'Could not save. Try again.' })
    }
    setSaving(false)
  }

  return (
    <form onSubmit={save} className="border p-6 shadow-sm bg-cream-paper space-y-4" style={{ borderColor: 'var(--rule)' }}>
      <Input
        label="Email these people when a tap is kicked"
        value={emails}
        onChange={(e) => setEmails(e.target.value)}
        placeholder="name@example.com, name@example.com"
        hint="Separate addresses with commas. Leave empty to send no emails."
      />
      {result && <Alert type={result.type} message={result.message} />}
      <Button type="submit" variant="secondary" size="sm" loading={saving} disabled={emails === saved}>
        Save
      </Button>
    </form>
  )
}
