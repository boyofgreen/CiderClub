'use client'

import { useEffect, useRef, useState } from 'react'
import type { SquareCardField } from '@/types/square-web-payments'

const SQUARE_APP_ID = process.env.NEXT_PUBLIC_SQUARE_APP_ID ?? ''
const SQUARE_LOCATION_ID = process.env.NEXT_PUBLIC_SQUARE_LOCATION_ID ?? ''
const SQUARE_SCRIPT_URL = SQUARE_APP_ID.startsWith('sandbox-')
  ? 'https://sandbox.web.squarecdn.com/v1/square.js'
  : 'https://web.squarecdn.com/v1/square.js'

export const squareWebPaymentsConfigured = !!SQUARE_APP_ID && !!SQUARE_LOCATION_ID

let scriptPromise: Promise<void> | null = null
function loadSquareScript(): Promise<void> {
  if (window.Square) return Promise.resolve()
  if (!scriptPromise) {
    scriptPromise = new Promise<void>((resolve, reject) => {
      const script = document.createElement('script')
      script.src = SQUARE_SCRIPT_URL
      script.onload = () => resolve()
      script.onerror = () => {
        scriptPromise = null
        reject(new Error('Failed to load Square'))
      }
      document.head.appendChild(script)
    })
  }
  return scriptPromise
}

/**
 * Mounts Square's hosted card field into `#${containerId}` while `active` is
 * true. Card numbers are typed into Square's iframe and never reach our server;
 * `tokenize()` returns a one-time token to save with the Cards API.
 */
export function useSquareCardField(containerId: string, active: boolean) {
  const cardRef = useRef<SquareCardField | null>(null)
  const [ready, setReady] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    if (!active || !squareWebPaymentsConfigured) return
    let cancelled = false
    setLoadError(null)

    ;(async () => {
      try {
        await loadSquareScript()
        if (cancelled || !window.Square) return
        const payments = await window.Square.payments(SQUARE_APP_ID, SQUARE_LOCATION_ID)
        const card = await payments.card()
        if (cancelled) {
          card.destroy().catch(() => {})
          return
        }
        await card.attach(`#${containerId}`)
        cardRef.current = card
        setReady(true)
      } catch (err) {
        console.error(err)
        if (!cancelled) setLoadError('Could not load the card form. Refresh the page and try again.')
      }
    })()

    return () => {
      cancelled = true
      cardRef.current?.destroy().catch(() => {})
      cardRef.current = null
      setReady(false)
    }
  }, [active, containerId])

  async function tokenize(): Promise<{ token: string } | { error: string }> {
    if (!cardRef.current) return { error: 'The card form is still loading.' }
    const result = await cardRef.current.tokenize()
    if (result.status !== 'OK' || !result.token) {
      return { error: result.errors?.map((e) => e.message).join(', ') || 'Check the card details and try again.' }
    }
    return { token: result.token }
  }

  return { ready, loadError, tokenize }
}
