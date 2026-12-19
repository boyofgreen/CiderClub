/** "Visa •••• 4242" — safe to use in client components */
export function describeCard(card: { brand: string; last4: string }): string {
  const brand = card.brand
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .replace('American Express', 'Amex')
  return `${brand === 'Unknown' ? 'Card' : brand} •••• ${card.last4}`
}

/** "exp 04/28", or '' when Square didn't give us an expiry */
export function describeExpiry(card: { expMonth: number | null; expYear: number | null }): string {
  if (!card.expMonth || !card.expYear) return ''
  return `exp ${String(card.expMonth).padStart(2, '0')}/${String(card.expYear).slice(-2)}`
}

/** True if the card's expiry month is already behind us */
export function isCardExpired(card: { expMonth: number | null; expYear: number | null }, now = new Date()): boolean {
  if (!card.expMonth || !card.expYear) return false
  return card.expYear < now.getFullYear() || (card.expYear === now.getFullYear() && card.expMonth < now.getMonth() + 1)
}
