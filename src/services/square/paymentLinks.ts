import { SquareError } from 'square'
import { prisma } from '@/lib/prisma'
import { squareClient } from '@/lib/square'

/** Thrown when we can't rule out that a payment link was already paid. */
export class PaymentLinkUnresolvedError extends Error {
  constructor() {
    super(
      "Couldn't confirm with Square whether this order's payment link was already paid, so nothing was charged. Try again in a moment, or check Square."
    )
    this.name = 'PaymentLinkUnresolvedError'
  }
}

/** The completed payment on a Square order, or null if it hasn't been paid. */
async function findCompletedPayment(squareOrderId: string) {
  const { order } = await squareClient.orders.get({ orderId: squareOrderId })
  for (const tender of order?.tenders ?? []) {
    const paymentId = tender.paymentId ?? tender.id
    if (!paymentId) continue
    const { payment } = await squareClient.payments.get({ paymentId })
    if (payment?.status === 'COMPLETED') return payment
  }
  return null
}

/** Mark the order billed if this Square order has been paid. */
async function settleIfPaid(orderId: string, squareOrderId: string): Promise<boolean> {
  const payment = await findCompletedPayment(squareOrderId)
  if (!payment?.id) return false

  // No inventory adjustment here: Square deducts stock itself when an order with
  // catalog items is paid at its checkout.
  const settled = await prisma.order.updateMany({
    where: { id: orderId, status: { notIn: ['BILLED', 'CANCELLED'] } },
    data: {
      status: 'BILLED',
      billingMethod: 'PAYMENT_LINK',
      squarePaymentId: payment.id,
      squareReceiptUrl: payment.receiptUrl ?? null,
      billedAt: payment.createdAt ? new Date(payment.createdAt) : new Date(),
      // amountMoney leaves out any tip the member added at checkout
      ...(payment.amountMoney?.amount != null
        ? { totalInCents: Number(payment.amountMoney.amount) }
        : {}),
    },
  })
  if (settled.count > 0) console.log(`[payment-link] order ${orderId} paid by link`)
  return true
}

async function getLink(linkId: string) {
  try {
    const { paymentLink } = await squareClient.checkout.paymentLinks.get({ id: linkId })
    return paymentLink ?? null
  } catch (err) {
    if (err instanceof SquareError && err.statusCode === 404) return null
    throw err
  }
}

/**
 * Ask Square whether an order's payment link has been paid and, if so, mark the
 * order billed. Square is the source of truth, so this is safe to call at any
 * time, from anywhere, and more than once. Returns true if the link was paid.
 */
export async function syncPaymentLink(orderId: string): Promise<boolean> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { squarePaymentLinkId: true },
  })
  if (!order?.squarePaymentLinkId) return false
  const link = await getLink(order.squarePaymentLinkId)
  return link?.orderId ? settleIfPaid(orderId, link.orderId) : false
}

/**
 * Call before collecting payment any other way. If the link was paid, marks the
 * order billed and returns true: don't charge. Otherwise turns the link off, so
 * the member can't also pay through it, and returns false.
 */
export async function closePaymentLink(orderId: string): Promise<boolean> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { squarePaymentLinkId: true },
  })
  const linkId = order?.squarePaymentLinkId
  if (!linkId) return false

  try {
    const link = await getLink(linkId)
    if (link?.orderId) {
      if (await settleIfPaid(orderId, link.orderId)) return true

      const deleted = await squareClient.checkout.paymentLinks.delete({ id: linkId })
      if (!deleted.cancelledOrderId) {
        // Square leaves this out when a payment got in just before the delete.
        if (await settleIfPaid(orderId, link.orderId)) return true
        throw new PaymentLinkUnresolvedError()
      }
    }
  } catch (err) {
    if (err instanceof PaymentLinkUnresolvedError) throw err
    console.error(`[payment-link] could not close link for order ${orderId}:`, err)
    throw new PaymentLinkUnresolvedError()
  }

  await prisma.order.updateMany({
    where: { id: orderId, squarePaymentLinkId: linkId },
    data: { squarePaymentLinkId: null, squarePaymentLinkUrl: null },
  })
  return false
}

/** Check every open order that has a payment link. Runs on a timer. */
export async function syncOpenPaymentLinks(): Promise<void> {
  const orders = await prisma.order.findMany({
    where: { squarePaymentLinkId: { not: null }, status: { notIn: ['BILLED', 'CANCELLED'] } },
    select: { id: true },
  })
  for (const { id } of orders) {
    await syncPaymentLink(id).catch((err) =>
      console.error(`[payment-link] check failed for order ${id}:`, err)
    )
  }
}
