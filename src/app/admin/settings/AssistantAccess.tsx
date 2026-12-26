'use client'

import { useEffect, useState } from 'react'
import { Card } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Alert } from '@/components/ui/Alert'

function instructions(key: string) {
  const url = `${window.location.origin}/api/site/hours`
  return `You can read and change the tasting room hours shown on the Hill Country Cider House website.

URL: ${url}
Send this header with every request: Authorization: Bearer ${key}
Keep the key private. Never repeat it in a message or a document.

See the current hours and their version number: GET ${url}
See earlier versions: GET ${url}/history

Change hours: PATCH ${url} with Content-Type: application/json. Send only what changes. An example, not real hours:
{
  "expected_version": 3,
  "reason": "New Year hours",
  "weekly": { "friday": "4PM - 10PM", "sunday": "closed" },
  "special": {
    "2026-12-31": { "hours": "2PM - 11PM", "note": "New Year's Eve" },
    "2027-01-01": { "hours": "closed", "note": "New Year's Day" }
  },
  "notice": { "title": "Holiday hours", "body": "Happy New Year!", "starts_on": "2026-12-28", "ends_on": "2027-01-01" }
}

For every change:
1. Read the current hours and use their version as "expected_version".
2. Send the change to ${url}?dry_run=true first. Nothing is published, and "changes" in the reply lists what would be different.
3. Show me those changes and wait for my yes.
4. Send the same change again without ?dry_run=true. It is live right away. Check that "published" is true and tell me the result.

- "weekly" is the regular schedule, every week. "special" is for single dates (YYYY-MM-DD).
- For a holiday or a one-time change, always use "special" and leave "weekly" alone.
- Write hours like "4PM - 8PM", or "closed". A date's note is optional and is shown on the website.
- Special dates show on the website from two weeks ahead and disappear on their own once they pass.
- To remove a special date, send null for it: {"special": {"2026-12-31": null}}.
- "notice" is an optional short message shown with the hours, through its "ends_on" date. Send null to remove it.
- To go back to an earlier version, send {"restore_version": 2}, with a dry run first.
- If you get an error, nothing was changed. The error says what to fix. Error 409 means the hours changed since you read them, so start again from step 1.`
}

/** Makes and removes the key an AI assistant uses to change the website hours. */
export function AssistantAccess() {
  const [active, setActive] = useState<boolean | null>(null)
  const [text, setText] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetch('/api/settings/assistant-key')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => setActive(d.active))
      .catch(() => setError('Could not check assistant access.'))
  }, [])

  async function send(method: 'POST' | 'DELETE') {
    setBusy(true)
    setError(null)
    setCopied(false)
    try {
      const res = await fetch('/api/settings/assistant-key', { method })
      if (!res.ok) throw new Error()
      const data = await res.json()
      setActive(method === 'POST')
      setText(method === 'POST' ? instructions(data.key) : null)
    } catch {
      setError('That did not work. Please try again.')
    }
    setBusy(false)
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(text!)
      setCopied(true)
    } catch {
      setError('Could not copy. Select the text and copy it yourself.')
    }
  }

  return (
    <Card>
      <h2 className="font-semibold text-stone-900 mb-1">AI Assistant</h2>
      <p className="text-sm text-stone-500 mb-4">
        Lets your AI assistant change the tasting room hours on the website, and nothing else. Anyone with
        the key can do this, so give it only to your assistant.
      </p>

      {text && (
        <div className="mb-4 space-y-3">
          <Alert type="warning" message="Copy this now. The key can't be shown again, but you can always make a new one." />
          <textarea
            readOnly
            rows={12}
            value={text}
            aria-label="Instructions for your assistant"
            className="w-full border border-stone-300 bg-white p-3 font-mono text-xs text-stone-700"
          />
          <Button variant="secondary" onClick={copy}>
            {copied ? 'Copied' : 'Copy instructions'}
          </Button>
        </div>
      )}

      {error && <Alert type="error" message={error} className="mb-4" />}

      {active !== null && (
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="saloon" onClick={() => send('POST')} loading={busy}>
            {active ? 'Replace key' : 'Create key'}
          </Button>
          {active && (
            <Button variant="secondary" onClick={() => send('DELETE')} disabled={busy}>
              Turn off access
            </Button>
          )}
          <p className="text-sm text-stone-500">
            {active ? 'Access is on. Replacing the key stops the old one.' : 'Access is off.'}
          </p>
        </div>
      )}
    </Card>
  )
}
