import { formatCents } from '@/lib/utils'

type Item = { quantity: number; unitPriceInCents: number; product?: { priceInCents?: number | null } | null }

/**
 * How an order's total is made up: bottles → member discount → shipping → tax.
 * Tax is shown as whatever remains of the saved total, so the lines always add
 * up to exactly what the member will be charged.
 */
export function orderBreakdown(order: {
  totalInCents: number
  discountPercent?: number | null
  shippingInCents?: number | null
  items: Item[]
}, planDiscountPercent = 0) {
  const bottles = order.items.reduce((s, i) => s + i.quantity, 0)
  const subtotal = order.items.reduce(
    (s, i) => s + i.quantity * (i.unitPriceInCents || i.product?.priceInCents || 2100),
    0
  )
  const discountPercent = Math.max(0, Math.min(100, order.discountPercent ?? planDiscountPercent))
  const discount = subtotal - Math.round(subtotal * (1 - discountPercent / 100))
  const shipping = order.shippingInCents ?? 0
  const tax = Math.max(0, order.totalInCents - (subtotal - discount + shipping))
  return { bottles, subtotal, discountPercent, discount, shipping, tax, total: order.totalInCents }
}

export function OrderTotalLines({
  breakdown: b,
  discountLabel = 'Member discount',
}: {
  breakdown: ReturnType<typeof orderBreakdown>
  discountLabel?: string
}) {
  return (
    <div className="space-y-1 text-sm">
      <div className="flex justify-between text-stone-600">
        <span>{b.bottles} bottle{b.bottles === 1 ? '' : 's'}</span>
        <span>{formatCents(b.subtotal)}</span>
      </div>
      {b.discount > 0 && (
        <div className="flex justify-between text-green-700">
          <span>{discountLabel} ({b.discountPercent}%)</span>
          <span>−{formatCents(b.discount)}</span>
        </div>
      )}
      {b.shipping > 0 && (
        <div className="flex justify-between text-stone-600">
          <span>Shipping</span>
          <span>{formatCents(b.shipping)}</span>
        </div>
      )}
      {b.tax > 0 && (
        <div className="flex justify-between text-stone-600">
          <span>Sales tax</span>
          <span>{formatCents(b.tax)}</span>
        </div>
      )}
      <div className="flex justify-between font-semibold text-stone-900 pt-1" style={{ borderTop: '1px solid var(--rule)' }}>
        <span>Total</span>
        <span>{formatCents(b.total)}</span>
      </div>
    </div>
  )
}

/** Collapsible "See price breakdown" for summary cards. */
export function OrderTotalDetails(props: { breakdown: ReturnType<typeof orderBreakdown>; discountLabel?: string }) {
  return (
    <details className="mt-3 group">
      <summary className="cursor-pointer list-none text-xs font-medium text-terracotta hover:text-terracotta-deep">
        <span className="group-open:hidden">See price breakdown</span>
        <span className="hidden group-open:inline">Hide price breakdown</span>
      </summary>
      <div className="mt-2 p-3" style={{ backgroundColor: 'var(--cream)', border: '1px solid var(--rule)' }}>
        <OrderTotalLines {...props} />
      </div>
    </details>
  )
}
