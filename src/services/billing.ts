import { prisma } from '@/lib/prisma'
import { chargeCardOnFile, createPaymentLink, BillingInProgressError } from '@/services/square/payments'
import { closePaymentLink, syncPaymentLink } from '@/services/square/paymentLinks'
import { adjustInventoryForOrder } from '@/services/square/inventory'
import { sendEmail } from '@/services/email/sender'
import { renderEmail, buildReceiptItemsTable } from '@/lib/emailTemplates'
import { appUrl } from '@/lib/resend'
import { getMemberPortalToken } from '@/services/orders'
import { getSalesTaxPercent, getShippingSettings } from '@/lib/settings'
import { orderDiscountPercent } from '@/lib/pricing'
import { formatShipTo } from '@/services/shipping'
import { cardBelongsToMember } from '@/services/square/cards'
import type { ShippingParam } from '@/services/square/payments'

type BillingMethod = 'CARD_ON_FILE' | 'PAYMENT_LINK' | 'IN_PERSON'

interface BillingResult {
  orderId: string
  success: boolean
  method: BillingMethod
  paymentId?: string
  paymentLinkUrl?: string
  /** The member had already paid by link, so nothing was charged */
  alreadyPaid?: boolean
  error?: string
}

/** Bill a single order */
export async function billOrder(
  orderId: string,
  method: BillingMethod,
  /** CARD_ON_FILE only: charge this card instead of the member's default */
  opts: { cardId?: string } = {}
): Promise<BillingResult> {
  const order = await prisma.order.findUniqueOrThrow({
    where: { id: orderId },
    include: {
      member: { include: { plan: true } },
      quarter: true,
      items: { include: { product: true } },
    },
  })

  if (order.status === 'BILLED') {
    return { orderId, success: true, method, paymentId: order.squarePaymentId ?? undefined }
  }

  const member = order.member

  // If the member has a payment link, make sure they haven't used it, and turn it
  // off so they can't pay a second time. With no card to charge, leave it on: it
  // may be the only way they can pay.
  const noCard = method === 'CARD_ON_FILE' && !(member.squareCustomerId && (opts.cardId ?? member.squareCardId))
  try {
    if (await (noCard ? syncPaymentLink(orderId) : closePaymentLink(orderId))) {
      return { orderId, success: true, method: 'PAYMENT_LINK', alreadyPaid: true }
    }
  } catch (err) {
    return { orderId, success: false, method, error: err instanceof Error ? err.message : String(err) }
  }

  if (method === 'IN_PERSON') {
    await prisma.order.update({
      where: { id: orderId },
      data: { status: 'BILLED', billedAt: new Date(), billingMethod: 'IN_PERSON' },
    })
    // Adjust Square inventory now that the sale is complete
    await adjustInventoryForOrder(orderId, order.items.map((i) => ({
      squareVariationId: i.product.squareVariationId,
      quantity: i.quantity,
    }))).catch((err) => console.error(`[inventory] Failed for order ${orderId}:`, err))

    // In-person checkout means they're walking out with their cider — send the
    // "already picked up" receipt.
    const itemsTable = buildReceiptItemsTable(
      order.items.map((i) => ({ name: i.product.name, quantity: i.quantity })),
      order.totalInCents,
      order.shippingInCents
    )
    const receipt = await renderEmail('RECEIPT_PICKEDUP', {
      firstName: member.firstName,
      quarterLabel: order.quarter?.label ?? 'Ad Hoc',
      itemsTable,
      receiptLink: '',
    })
    await sendEmail({
      to: member.email,
      subject: receipt.subject,
      html: receipt.html,
      type: 'RECEIPT',
      memberId: member.id,
      metadata: { pickedUp: true, method: 'IN_PERSON' },
    }).catch((err) => console.error(`[billing] receipt email failed for ${orderId}:`, err))

    return { orderId, success: true, method }
  }

  if (method === 'CARD_ON_FILE') {
    if (!member.squareCustomerId || !(opts.cardId ?? member.squareCardId)) {
      // Flag the order and email the member a magic link to set up a card,
      // mirroring the card-decline path so bulk billing surfaces this clearly.
      await prisma.order.update({
        where: { id: orderId },
        data: { status: 'PAYMENT_FAILED' },
      })
      const token = await getMemberPortalToken(member.id)
      const failed = await renderEmail('PAYMENT_FAILED', {
        firstName: member.firstName,
        quarterLabel: order.quarter?.label ?? 'Ad Hoc',
        portalUrl: `${appUrl}/magic?t=${token}&next=/member/profile?card=1`,
      })
      await sendEmail({
        to: member.email,
        subject: failed.subject,
        html: failed.html,
        type: 'PAYMENT_FAILED',
        memberId: member.id,
      })
      return { orderId, success: false, method, error: 'No card on file' }
    }
    // An admin picked a specific card. Make sure it's really one of this
    // member's active cards before charging it — and don't flag the order or
    // email the member if it isn't, since nothing was attempted.
    const cardId = (opts.cardId ?? member.squareCardId)!
    if (opts.cardId && opts.cardId !== member.squareCardId) {
      const ok = await cardBelongsToMember(member, opts.cardId).catch(() => false)
      if (!ok) {
        return { orderId, success: false, method, error: "That card isn't on file for this member" }
      }
    }
    try {
      const taxRatePercent = await getSalesTaxPercent()
      const result = await chargeCardOnFile({
        orderId,
        squareCustomerId: member.squareCustomerId,
        squareCardId: cardId,
        memberName: `${member.firstName} ${member.lastName}`,
        memberEmail: member.email,
        quarterLabel: order.quarter?.label ?? 'Ad Hoc',
        discountPercent: orderDiscountPercent(order, member.plan),
        taxRatePercent,
        shipping: await shippingParamFor(order),
        items: order.items.map((i) => ({
          productName: i.product.name,
          squareVariationId: i.product.squareVariationId,
          quantity: i.quantity,
          unitPriceInCents: i.unitPriceInCents || i.product.priceInCents || 2100,
        })),
      })

      // Adjust Square inventory now that payment succeeded
      await adjustInventoryForOrder(orderId, order.items.map((i) => ({
        squareVariationId: i.product.squareVariationId,
        quantity: i.quantity,
      }))).catch((err) => console.error(`[inventory] Failed for order ${orderId}:`, err))

      // Send the appropriate receipt. If the order was already picked up, thank
      // them. If we billed with the quarter and they haven't collected yet, prompt
      // a pickup. (This branch is always CARD_ON_FILE.)
      const alreadyPickedUp = !!order.pickedUpAt
      const token = await getMemberPortalToken(member.id)
      const itemsTable = buildReceiptItemsTable(
        order.items.map((i) => ({ name: i.product.name, quantity: i.quantity })),
        result.totalInCents,
        order.shippingInCents
      )
      const receiptLink = result.receiptUrl
        ? `<p style="text-align:center"><a href="${result.receiptUrl}">View Square Receipt</a></p>`
        : ''
      const isShipping = order.fulfillment === 'SHIP'
      const receipt = await renderEmail(
        isShipping ? 'RECEIPT_SHIPPING' : alreadyPickedUp ? 'RECEIPT_PICKEDUP' : 'RECEIPT_PICKUP_NEEDED',
        {
          firstName: member.firstName,
          quarterLabel: order.quarter?.label ?? 'Ad Hoc',
          itemsTable,
          receiptLink,
          shipTo: formatShipTo(order),
          portalUrl: `${appUrl}/magic?t=${token}&next=/member/orders/${orderId}`,
        }
      )
      await sendEmail({
        to: member.email,
        subject: receipt.subject,
        html: receipt.html,
        type: 'RECEIPT',
        memberId: member.id,
        metadata: { pickedUp: alreadyPickedUp, shipping: isShipping },
      })

      return { orderId, success: true, method, paymentId: result.paymentId }
    } catch (err) {
      // Another request is mid-charge (e.g. a double-click). Leave the order
      // alone — marking it failed and emailing the member would be wrong.
      if (err instanceof BillingInProgressError) {
        return { orderId, success: false, method, error: err.message }
      }
      console.error(`[billing] chargeCardOnFile failed for order ${orderId}:`, err)
      // Mark as failed and notify member
      await prisma.order.update({
        where: { id: orderId },
        data: { status: 'PAYMENT_FAILED' },
      })

      const token = await getMemberPortalToken(member.id)
      const failed = await renderEmail('PAYMENT_FAILED', {
        firstName: member.firstName,
        quarterLabel: order.quarter?.label ?? 'Ad Hoc',
        portalUrl: `${appUrl}/magic?t=${token}&next=/member/profile?card=1`,
      })
      await sendEmail({
        to: member.email,
        subject: failed.subject,
        html: failed.html,
        type: 'PAYMENT_FAILED',
        memberId: member.id,
      })

      return { orderId, success: false, method, error: String(err) }
    }
  }

  if (method === 'PAYMENT_LINK') {
    try {
      const taxRatePercent = await getSalesTaxPercent()
      const result = await createPaymentLink({
        orderId,
        memberEmail: member.email,
        memberName: `${member.firstName} ${member.lastName}`,
        quarterLabel: order.quarter?.label ?? 'Ad Hoc',
        discountPercent: orderDiscountPercent(order, member.plan),
        taxRatePercent,
        shipping: await shippingParamFor(order),
        items: order.items.map((i) => ({
          productName: i.product.name,
          squareVariationId: i.product.squareVariationId,
          quantity: i.quantity,
          unitPriceInCents: i.unitPriceInCents || i.product.priceInCents || 2100,
        })),
        redirectUrl: `${appUrl}/member/orders/${orderId}`,
      })

      return { orderId, success: true, method, paymentLinkUrl: result.url }
    } catch (err) {
      return { orderId, success: false, method, error: String(err) }
    }
  }

  return { orderId, success: false, method, error: 'Unknown billing method' }
}

/** Shipping details for Square, or null for a pickup order. */
async function shippingParamFor(order: {
  fulfillment: string
  shippingInCents: number
  shipName: string | null
  shipPhone: string | null
  shipAddress1: string | null
  shipAddress2: string | null
  shipCity: string | null
  shipState: string | null
  shipZip: string | null
}): Promise<ShippingParam | null> {
  if (order.fulfillment !== 'SHIP' || order.shippingInCents <= 0) return null
  const { taxable } = await getShippingSettings()
  return {
    feeInCents: order.shippingInCents,
    taxable,
    name: order.shipName ?? '',
    phone: order.shipPhone,
    address1: order.shipAddress1 ?? '',
    address2: order.shipAddress2,
    city: order.shipCity ?? '',
    state: order.shipState ?? '',
    zip: order.shipZip ?? '',
  }
}

/** Tell the member their shipping order is on its way (with tracking, if we have it). */
export async function sendShippedEmail(orderId: string): Promise<void> {
  const order = await prisma.order.findUniqueOrThrow({
    where: { id: orderId },
    include: { member: true, quarter: true },
  })
  const token = await getMemberPortalToken(order.memberId)
  const email = await renderEmail('ORDER_SHIPPED', {
    firstName: order.member.firstName,
    quarterLabel: order.quarter?.label ?? 'Ad Hoc',
    shipTo: formatShipTo(order),
    trackingLine: order.trackingNumber
      ? `<p>Tracking number: <strong>${escapeHtml(order.trackingNumber)}</strong></p>`
      : '',
    portalUrl: `${appUrl}/magic?t=${token}&next=/member/orders/${orderId}`,
  })
  await sendEmail({
    to: order.member.email,
    subject: email.subject,
    html: email.html,
    type: 'ORDER_SHIPPED',
    memberId: order.memberId,
    metadata: { orderId, trackingNumber: order.trackingNumber },
  })
}

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

/** Bill all eligible orders for an entire quarter */
export async function billQuarter(
  quarterId: string,
  method: BillingMethod
): Promise<{ total: number; success: number; failed: number; skipped: number; results: BillingResult[] }> {
  // Include any order that's not already billed or cancelled. billOrder() short-circuits
  // BILLED orders, so this is safe; expanding the set means admins don't need to run
  // "Lock Quarter" first for billing to find anything.
  const orders = await prisma.order.findMany({
    where: {
      quarterId,
      status: { in: ['PENDING_CUSTOMIZATION', 'CUSTOMIZED', 'LOCKED', 'AWAITING_PICKUP', 'PAYMENT_FAILED'] },
    },
  })

  const results: BillingResult[] = []
  let success = 0
  let failed = 0
  let skipped = 0

  for (const order of orders) {
    if (order.status === 'BILLED') { skipped++; continue }
    const result = await billOrder(order.id, method)
    results.push(result)
    if (result.success) success++
    else failed++
  }

  // Update quarter status
  await prisma.quarter.update({ where: { id: quarterId }, data: { status: 'BILLING' } })

  return { total: orders.length, success, failed, skipped, results }
}
