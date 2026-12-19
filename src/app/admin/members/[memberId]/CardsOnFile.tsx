'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Alert } from '@/components/ui/Alert'
import { Input } from '@/components/ui/Input'
import { Spinner } from '@/components/ui/Spinner'
import { CreditCard, Plus, Trash2 } from 'lucide-react'
import { describeCard, describeExpiry, isCardExpired } from '@/lib/cardLabel'
import { useSquareCardField, squareWebPaymentsConfigured } from '@/components/payments/useSquareCardField'

export interface AdminCard {
  cardId: string
  last4: string
  brand: string
  expMonth: number | null
  expYear: number | null
  cardholderName: string | null
  isDefault: boolean
}

const CONTAINER_ID = 'admin-card-container'

/**
 * Staff view of a member's saved cards: which one billing uses by default,
 * switch the default, remove old cards, and key in a new card at the counter.
 */
export function CardsOnFile({ memberId, memberName }: { memberId: string; memberName: string }) {
  const router = useRouter()
  const [cards, setCards] = useState<AdminCard[] | null>(null)
  const [defaultMissing, setDefaultMissing] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [busyCardId, setBusyCardId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const [adding, setAdding] = useState(false)
  const [cardholderName, setCardholderName] = useState(memberName)
  const [makeDefault, setMakeDefault] = useState(true)
  const [saving, setSaving] = useState(false)
  const cardField = useSquareCardField(CONTAINER_ID, adding)

  const load = useCallback(async () => {
    setLoadError(null)
    const res = await fetch(`/api/members/${memberId}/cards`)
    const data = await res.json().catch(() => ({}))
    if (res.ok) {
      setCards(data.cards)
      setDefaultMissing(!!data.defaultMissing)
    } else {
      setLoadError(data.error ?? 'Could not load cards from Square.')
      setCards([])
    }
  }, [memberId])

  useEffect(() => { load() }, [load])

  function flash(message: string) {
    setSuccess(message)
    setTimeout(() => setSuccess(null), 4000)
  }

  async function makeCardDefault(card: AdminCard) {
    setBusyCardId(card.cardId)
    setError(null)
    const res = await fetch(`/api/members/${memberId}/cards`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cardId: card.cardId }),
    })
    const data = await res.json().catch(() => ({}))
    setBusyCardId(null)
    if (res.ok) {
      flash(`${describeCard(card)} is now the default card.`)
      await load()
      router.refresh()
    } else {
      setError(data.error ?? 'Could not change the default card.')
    }
  }

  async function removeCard(card: AdminCard) {
    if (!confirm(`Remove ${describeCard(card)} from this member? It's disabled in Square and can't be charged again.`)) return
    setBusyCardId(card.cardId)
    setError(null)
    const res = await fetch(`/api/members/${memberId}/cards?cardId=${encodeURIComponent(card.cardId)}`, {
      method: 'DELETE',
    })
    const data = await res.json().catch(() => ({}))
    setBusyCardId(null)
    if (res.ok) {
      flash(`${describeCard(card)} removed.`)
      await load()
      router.refresh()
    } else {
      setError(data.error ?? 'Could not remove the card.')
    }
  }

  async function saveNewCard() {
    setSaving(true)
    setError(null)
    const tokenized = await cardField.tokenize()
    if ('error' in tokenized) {
      setError(tokenized.error)
      setSaving(false)
      return
    }
    const res = await fetch(`/api/members/${memberId}/cards`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sourceId: tokenized.token, cardholderName: cardholderName.trim(), makeDefault }),
    })
    const data = await res.json().catch(() => ({}))
    setSaving(false)
    if (res.ok) {
      setAdding(false)
      const label = data.last4 ? describeCard({ brand: data.brand ?? 'UNKNOWN', last4: data.last4 }) : 'Card'
      flash(`${label} saved${makeDefault || !cards?.length ? ' as the default card' : ''}.`)
      await load()
      router.refresh()
    } else {
      setError(data.error ?? 'Could not save the card.')
    }
  }

  function startAdding() {
    setError(null)
    setCardholderName(memberName)
    setMakeDefault(true)
    setAdding(true)
  }

  return (
    <Card>
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <CreditCard className="h-4 w-4 text-stone-500" />
          <h2 className="font-semibold text-stone-900">Cards on File</h2>
        </div>
        {!adding && (
          <button
            onClick={startAdding}
            className="flex items-center gap-1 text-xs font-medium text-terracotta hover:text-terracotta-deep"
          >
            <Plus className="h-3.5 w-3.5" /> Add card
          </button>
        )}
      </div>

      {success && <Alert type="success" message={success} className="mb-3" />}
      {error && <Alert type="error" message={error} className="mb-3" />}
      {loadError && <Alert type="error" message={loadError} className="mb-3" />}
      {defaultMissing && (
        <Alert
          type="warning"
          message="The saved default card is no longer active in Square. Pick a default below or add a new card."
          className="mb-3"
        />
      )}

      {cards === null ? (
        <div className="flex justify-center py-4"><Spinner /></div>
      ) : cards.length === 0 && !loadError ? (
        <p className="text-sm text-stone-400 py-2">No cards on file.</p>
      ) : (
        <ul className="divide-y divide-stone-100">
          {cards.map((card) => {
            const expired = isCardExpired(card)
            const busy = busyCardId === card.cardId
            return (
              <li key={card.cardId} className="py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-stone-800">{describeCard(card)}</span>
                      {card.isDefault && <Badge color="green">Default</Badge>}
                      {expired && <Badge color="red">Expired</Badge>}
                    </div>
                    <p className="text-xs text-stone-400 truncate">
                      {[card.cardholderName, describeExpiry(card)].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    {busy ? (
                      <Spinner className="h-4 w-4" />
                    ) : (
                      <>
                        {!card.isDefault && (
                          <button
                            onClick={() => makeCardDefault(card)}
                            disabled={!!busyCardId}
                            className="text-xs font-medium text-terracotta hover:text-terracotta-deep"
                          >
                            Make default
                          </button>
                        )}
                        <button
                          onClick={() => removeCard(card)}
                          disabled={!!busyCardId}
                          className="text-stone-400 hover:text-red-600"
                          title="Remove card"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {adding && (
        <div className="mt-3 border-t pt-3 space-y-3" style={{ borderColor: 'var(--rule)' }}>
          {!squareWebPaymentsConfigured ? (
            <Alert type="error" message="The Square card form isn't configured (NEXT_PUBLIC_SQUARE_APP_ID / NEXT_PUBLIC_SQUARE_LOCATION_ID)." />
          ) : (
            <>
              <Input
                label="Name on card"
                value={cardholderName}
                onChange={(e) => setCardholderName(e.target.value)}
              />
              <div>
                <div id={CONTAINER_ID} />
                {!cardField.ready && !cardField.loadError && (
                  <div className="flex justify-center py-3"><Spinner /></div>
                )}
                {cardField.loadError && <Alert type="error" message={cardField.loadError} />}
              </div>
              {(cards?.length ?? 0) > 0 && (
                <label className="flex items-center gap-2 text-sm text-stone-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={makeDefault}
                    onChange={(e) => setMakeDefault(e.target.checked)}
                    className="accent-terracotta"
                  />
                  Make this the default card for billing
                </label>
              )}
              <p className="text-xs text-stone-400">
                Card details go straight to Square and are never stored here.
              </p>
            </>
          )}
          <div className="flex gap-2 justify-end">
            <Button variant="secondary" size="sm" onClick={() => { setAdding(false); setError(null) }}>
              Cancel
            </Button>
            {squareWebPaymentsConfigured && (
              <Button size="sm" onClick={saveNewCard} loading={saving} disabled={!cardField.ready}>
                Save card
              </Button>
            )}
          </div>
        </div>
      )}
    </Card>
  )
}
