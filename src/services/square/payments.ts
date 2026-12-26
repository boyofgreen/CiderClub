import { squareClient } from '@/lib/square'
import { prisma } from '@/lib/prisma'
import { clubName } from '@/lib/resend'
import type { Square } from 'square'
import { describeCard } from '@/lib/cardLabel'

/** Where and how much to ship, when the member chose shipping */
export interface ShippingParam {
  feeInCents: number
  taxable: boolean
  name: string
  phone: string | null
  address1: string
  address2: string | null
  city: string
  state: string
  zip: string
}

export interface LineItemParam {
  productName: string
  squareVariationId: string | null
  quantity: number
  unitPriceInCents: number
}

interface ChargeParams {
  orderId: string
  squareCustomerId: string
  squareCardId: string
  memberName: string
  memberEmail: string
  quarterLabel: string
  discountPercent: number
  taxRatePercent: number
  items: LineItemParam[]
  shipping?: ShippingParam | null
}

interface ChargeResult {
  paymentId: string
  /** Square's calculated total — what was actually charged */
  totalInCents: number
  receiptUrl: string | null
  status: string
}

interface PaymentLinkParams {
  orderId: string
  memberEmail: string
  memberName: string
  quarterLabel: string
  discountPercent: number
  taxRatePercent: number
  items: LineItemParam[]
  shipping?: ShippingParam | null
  redirectUrl?: string
}

/** Build the Square Order body shared by both card-on-file and payment-link flows */
function buildOrderBody(params: {
  locationId: string
  squareCustomerId?: string
  internalOrderId: string
  memberName: string
  memberEmail: string
  quarterLabel: string
  discountPercent: number
  taxRatePercent: number
  items: LineItemParam[]
  shipping?: ShippingParam | null
}): Square.Order {
  const lineItems = params.items.map((item) => ({
    // Link to catalog variation so Square shows the real product name on the receipt.
    // basePriceMoney always overrides the catalog price so the charge matches our records.
    ...(item.squareVariationId ? { catalogObjectId: item.squareVariationId } : {}),
    name: item.productName,
    quantity: String(item.quantity),
    basePriceMoney: {
      amount: BigInt(item.unitPriceInCents),
      currency: 'USD' as const,
    },
  }))

  const discounts =
    params.discountPercent > 0
      ? [
          {
            name: `${params.discountPercent}% member discount`,
            type: 'FIXED_PERCENTAGE' as const,
            percentage: String(params.discountPercent),
            scope: 'ORDER' as const,
          },
        ]
      : []

  // Order-level sales tax. Using Square's `taxes` field (not a line item) so it
  // shows up correctly in Square's tax reports for year-end reconciliation.
  const taxes =
    params.taxRatePercent > 0
      ? [
          {
            name: 'Sales Tax',
            type: 'ADDITIVE' as const,
            percentage: String(params.taxRatePercent),
            scope: 'ORDER' as const,
          },
        ]
      : []

  return {
    locationId: params.locationId,
    ...(params.squareCustomerId ? { customerId: params.squareCustomerId } : {}),
    referenceId: params.internalOrderId,
    lineItems,
    discounts,
    taxes,
    // Shipping is a flat service charge: after the member discount (which only
    // covers the cider) and, in Texas, subject to sales tax.
    serviceCharges: params.shipping
      ? [
          {
            name: 'Shipping',
            amountMoney: { amount: BigInt(params.shipping.feeInCents), currency: 'USD' as const },
            calculationPhase: 'SUBTOTAL_PHASE' as const,
            taxable: params.shipping.taxable,
          },
        ]
      : [],
    fulfillments: [
      params.shipping
        ? {
            type: 'SHIPMENT' as const,
            state: 'PROPOSED' as const,
            shipmentDetails: {
              shippingNote: `${params.quarterLabel} — ${clubName} quarterly order (adult signature required)`,
              recipient: {
                displayName: params.shipping.name,
                emailAddress: params.memberEmail,
                ...(params.shipping.phone ? { phoneNumber: params.shipping.phone } : {}),
                address: {
                  addressLine1: params.shipping.address1,
                  ...(params.shipping.address2 ? { addressLine2: params.shipping.address2 } : {}),
                  locality: params.shipping.city,
                  administrativeDistrictLevel1: params.shipping.state,
                  postalCode: params.shipping.zip,
                  country: 'US' as const,
                },
              },
            },
          }
        : {
            type: 'PICKUP' as const,
            state: 'PROPOSED' as const,
            pickupDetails: {
              scheduleType: 'ASAP' as const,
              note: `${params.quarterLabel} — ${clubName} quarterly pickup`,
              recipient: {
                displayName: params.memberName,
                emailAddress: params.memberEmail,
              },
            },
          },
    ],
  }
}

/** Charge a saved card on file, creating a proper itemized Square Order first */
export async function chargeCardOnFile(params: ChargeParams): Promise<ChargeResult> {
  const locationId = process.env.SQUARE_LOCATION_ID
  if (!locationId) throw new Error('SQUARE_LOCATION_ID is not configured')

  const attempt = await claimBillingAttempt(params.orderId)
  try {
    return await chargeAttempt(params, locationId, attempt)
  } finally {
    await prisma.order
      .update({ where: { id: params.orderId }, data: { billingLockedAt: null } })
      .catch((err) => console.error(`[billing] failed to release lock on ${params.orderId}:`, err))
  }
}

/** Thrown when another request holds the billing lock. Not a card decline. */
export class BillingInProgressError extends Error {
  constructor() {
    super('This order is already billed or being billed right now. Refresh in a moment.')
    this.name = 'BillingInProgressError'
  }
}

/** A lock older than this is assumed to belong to a crashed request. */
const BILLING_LOCK_TTL_MS = 2 * 60 * 1000

/**
 * Take the per-order billing lock and bump the attempt counter in one atomic
 * update. Square idempotency keys are derived from the attempt number, so a
 * retry after a decline (or after the member updates their card) is a genuine
 * new charge rather than a replay of the old response — while the lock keeps a
 * double-click from charging twice.
 */
async function claimBillingAttempt(orderId: string): Promise<number> {
  const claimed = await prisma.order.updateMany({
    where: {
      id: orderId,
      status: { not: 'BILLED' },
      OR: [
        { billingLockedAt: null },
        { billingLockedAt: { lt: new Date(Date.now() - BILLING_LOCK_TTL_MS) } },
      ],
    },
    data: { billingLockedAt: new Date(), billingAttempts: { increment: 1 } },
  })
  if (claimed.count === 0) {
    throw new BillingInProgressError()
  }
  const { billingAttempts } = await prisma.order.findUniqueOrThrow({
    where: { id: orderId },
    select: { billingAttempts: true },
  })
  return billingAttempts
}

async function chargeAttempt(
  params: ChargeParams,
  locationId: string,
  attempt: number
): Promise<ChargeResult> {
  // 1. Create a Square Order with line items and pickup fulfillment
  const orderResponse = await squareClient.orders.create({
    idempotencyKey: `order-${params.orderId}-${attempt}`,
    order: buildOrderBody({
      locationId,
      squareCustomerId: params.squareCustomerId,
      internalOrderId: params.orderId,
      memberName: params.memberName,
      memberEmail: params.memberEmail,
      quarterLabel: params.quarterLabel,
      discountPercent: params.discountPercent,
      taxRatePercent: params.taxRatePercent,
      items: params.items,
      shipping: params.shipping,
    }),
  })

  const squareOrder = orderResponse.order
  if (!squareOrder?.id) throw new Error('Square order creation failed — no order ID returned')

  const squareOrderTotal = Number(squareOrder.totalMoney?.amount ?? 0)

  // 2. Pay the Square Order
  const paymentResponse = await squareClient.payments.create({
    idempotencyKey: `bill-${params.orderId}-${attempt}`,
    sourceId: params.squareCardId,
    customerId: params.squareCustomerId,
    orderId: squareOrder.id,
    locationId,
    amountMoney: {
      amount: BigInt(squareOrderTotal),
      currency: 'USD',
    },
    statementDescriptionIdentifier: 'CIDER CLUB',
  })

  const payment = paymentResponse.payment
  if (!payment?.id) throw new Error('Square payment failed — no payment ID returned')

  const chargedCard = payment.cardDetails?.card
  const chargedCardLabel = chargedCard?.last4
    ? describeCard({ brand: chargedCard.cardBrand ?? 'UNKNOWN', last4: chargedCard.last4 })
    : null

  await prisma.order.update({
    where: { id: params.orderId },
    data: {
      status: 'BILLED',
      totalInCents: squareOrderTotal, // reconcile with Square's calculated total
      squarePaymentId: payment.id,
      squareReceiptUrl: payment.receiptUrl ?? null,
      billedAt: new Date(),
      billingMethod: 'CARD_ON_FILE',
      chargedCardLabel,
      billingLockedAt: null,
    },
  })

  return {
    paymentId: payment.id,
    totalInCents: squareOrderTotal,
    receiptUrl: payment.receiptUrl ?? null,
    status: payment.status ?? 'UNKNOWN',
  }
}

/** Generate a Square payment link backed by a proper itemized order */
export async function createPaymentLink(
  params: PaymentLinkParams
): Promise<{ url: string; linkId: string }> {
  const locationId = process.env.SQUARE_LOCATION_ID
  if (!locationId) throw new Error('SQUARE_LOCATION_ID is not configured')

  const { billingAttempts: attempt } = await prisma.order.update({
    where: { id: params.orderId },
    data: { billingAttempts: { increment: 1 } },
    select: { billingAttempts: true },
  })

  // Don't add prePopulatedData.buyerEmail here: Square rejects it when the order
  // has a fulfillment (CONFLICTING_PARAMETERS). The member's email goes in the
  // fulfillment recipient instead, which buildOrderBody sets.
  const response = await squareClient.checkout.paymentLinks.create({
    idempotencyKey: `link-${params.orderId}-${attempt}`,
    description: `${clubName} — ${params.quarterLabel} order`,
    order: buildOrderBody({
      locationId,
      internalOrderId: params.orderId,
      memberName: params.memberName,
      memberEmail: params.memberEmail,
      quarterLabel: params.quarterLabel,
      discountPercent: params.discountPercent,
      taxRatePercent: params.taxRatePercent,
      items: params.items,
      shipping: params.shipping,
    }),
    checkoutOptions: {
      redirectUrl: params.redirectUrl,
    },
  })

  const link = response.paymentLink
  if (!link?.id || !link.url) throw new Error('Failed to create payment link')

  await prisma.order.update({
    where: { id: params.orderId },
    data: {
      squarePaymentLinkId: link.id,
      squarePaymentLinkUrl: link.url,
      billingMethod: 'PAYMENT_LINK',
    },
  })

  return { url: link.url, linkId: link.id }
}
