'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Check, ShoppingCart, Trash2 } from 'lucide-react'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/utils'
import { MAX_SUPPLY_ITEM_LENGTH, MAX_SUPPLY_NOTES_LENGTH, STANDARD_SUPPLIES } from '@/lib/supplies'

type StandardSupply = (typeof STANDARD_SUPPLIES)[number]

export interface SupplyRequestRow {
  id: string
  item: string
  notes: string | null
  requestedBy: string | null
  requestedOn: string
}

const FIELD_CLASSES =
  'w-full border border-stone-300 bg-white px-3 py-2 text-sm text-stone-800 placeholder:text-stone-400 focus:border-terracotta focus:outline-none focus:ring-1 focus:ring-terracotta'

/** Tasting room shopping list: request supplies, then check them off once bought. */
export function SupplyRequests({ requests }: { requests: SupplyRequestRow[] }) {
  const router = useRouter()
  const [refreshing, startRefresh] = useTransition()
  const [selected, setSelected] = useState<StandardSupply[]>([])
  const [otherOpen, setOtherOpen] = useState(false)
  const [otherItem, setOtherItem] = useState('')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const alreadyOpen = new Set(requests.map((r) => r.item.toLowerCase()))
  const items = selected.filter((item) => !alreadyOpen.has(item.toLowerCase()))
  const other = otherOpen ? otherItem.trim() : ''
  const count = items.length + (other ? 1 : 0)
  const canSubmit = count > 0 && !(otherOpen && !other)

  function toggle(item: StandardSupply) {
    setSelected((prev) => (prev.includes(item) ? prev.filter((i) => i !== item) : [...prev, item]))
  }

  async function send(url: string, init: RequestInit, fallback: string): Promise<boolean> {
    setError(null)
    try {
      const res = await fetch(url, init)
      if (res.ok) {
        startRefresh(() => router.refresh())
        return true
      }
      const data = await res.json().catch(() => ({}))
      setError(data.error ?? fallback)
    } catch {
      setError(fallback)
    }
    return false
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!canSubmit) return
    setSaving(true)
    const ok = await send(
      '/api/admin/supply-requests',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items, otherItem: other || undefined, notes }),
      },
      'Could not send the request. Try again.'
    )
    if (ok) {
      setSelected([])
      setOtherOpen(false)
      setOtherItem('')
      setNotes('')
    }
    setSaving(false)
  }

  async function update(request: SupplyRequestRow, method: 'PATCH' | 'DELETE') {
    if (method === 'DELETE' && !confirm(`Remove ${request.item} from the list?`)) return
    setBusyId(request.id)
    await send(`/api/admin/supply-requests/${request.id}`, { method }, 'Could not update the list. Try again.')
    setBusyId(null)
  }

  const chipClasses = (on: boolean) =>
    cn(
      'inline-flex items-center gap-1.5 border px-3 py-2 text-sm font-medium transition',
      'disabled:cursor-not-allowed disabled:opacity-50',
      on
        ? 'border-terracotta bg-terracotta text-cream'
        : 'border-stone-300 bg-white text-stone-700 hover:border-terracotta'
    )

  return (
    <section className="border p-6 shadow-sm bg-cream-paper" style={{ borderColor: 'var(--rule)' }}>
      <div className="flex items-center gap-2 mb-1">
        <ShoppingCart className="h-4 w-4 text-terracotta" />
        <h2 className="font-semibold text-stone-900">Tasting Room Supplies</h2>
      </div>
      <p className="text-sm text-stone-500 mb-4">Pick what we&apos;re running low on and it goes on the shopping list. Each request is emailed to the cider house.</p>

      {error && <Alert type="error" message={error} className="mb-4" />}

      <div className="grid gap-6 lg:grid-cols-2">
        <form onSubmit={submit} className="space-y-4">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Supplies to request">
            {STANDARD_SUPPLIES.map((item) => {
              const listed = alreadyOpen.has(item.toLowerCase())
              const on = !listed && selected.includes(item)
              return (
                <button
                  key={item}
                  type="button"
                  aria-pressed={on}
                  disabled={listed || saving}
                  title={listed ? 'Already on the list' : undefined}
                  onClick={() => toggle(item)}
                  className={chipClasses(on)}
                >
                  {(on || listed) && <Check className="h-3.5 w-3.5" />}
                  {item}
                </button>
              )
            })}
            <button
              type="button"
              aria-pressed={otherOpen}
              disabled={saving}
              onClick={() => setOtherOpen((v) => !v)}
              className={chipClasses(otherOpen)}
            >
              {otherOpen && <Check className="h-3.5 w-3.5" />}
              Other
            </button>
          </div>

          {otherOpen && (
            <div>
              <label htmlFor="supply-other" className="block text-sm font-medium text-stone-700 mb-1">
                What else do you need?
              </label>
              <input
                id="supply-other"
                autoFocus
                value={otherItem}
                onChange={(e) => setOtherItem(e.target.value)}
                maxLength={MAX_SUPPLY_ITEM_LENGTH}
                className={FIELD_CLASSES}
              />
            </div>
          )}

          <div>
            <label htmlFor="supply-notes" className="block text-sm font-medium text-stone-700 mb-1">
              Notes <span className="font-normal text-stone-400">(optional)</span>
            </label>
            <textarea
              id="supply-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={MAX_SUPPLY_NOTES_LENGTH}
              placeholder="Brand, size, how many, how soon"
              className={FIELD_CLASSES}
            />
          </div>

          <Button type="submit" variant="saloon" size="sm" loading={saving} disabled={!canSubmit}>
            {count > 1 ? `Request ${count} items` : 'Request'}
          </Button>
        </form>

        <div>
          <h3 className="text-sm font-semibold text-stone-700 mb-1">
            To buy{requests.length > 0 && ` (${requests.length})`}
          </h3>
          {requests.length === 0 ? (
            <p className="py-4 text-sm text-stone-400">Nothing on the list right now.</p>
          ) : (
            <ul className={cn('divide-y divide-stone-100', refreshing && 'opacity-60')}>
              {requests.map((request) => (
                <li key={request.id} className="flex items-start justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-stone-800 break-words">{request.item}</p>
                    {request.notes && (
                      <p className="text-sm text-stone-600 whitespace-pre-line break-words">{request.notes}</p>
                    )}
                    <p className="text-xs text-stone-400">
                      {[request.requestedBy, request.requestedOn].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <button
                      type="button"
                      onClick={() => update(request, 'PATCH')}
                      disabled={busyId !== null}
                      aria-label={`Mark ${request.item} purchased`}
                      className="text-xs font-medium text-terracotta hover:text-terracotta-deep disabled:opacity-50"
                    >
                      Mark purchased
                    </button>
                    <button
                      type="button"
                      onClick={() => update(request, 'DELETE')}
                      disabled={busyId !== null}
                      aria-label={`Remove ${request.item} from the list`}
                      className="text-stone-400 hover:text-red-600 disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  )
}
