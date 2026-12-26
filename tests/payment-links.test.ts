import { order, emails, square, reset, ORDER_ID, TOTAL } from './fakes'
import { before, beforeEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'

let billOrder: typeof import('@/services/billing').billOrder
let syncOpenPaymentLinks: typeof import('@/services/square/paymentLinks').syncOpenPaymentLinks
let webhook: typeof import('@/app/api/square/webhook/route').POST

// Loaded here rather than at the top so the fakes are in place first.
before(async () => {
  ;({ billOrder } = await import('@/services/billing'))
  ;({ syncOpenPaymentLinks } = await import('@/services/square/paymentLinks'))
  ;({ POST: webhook } = await import('@/app/api/square/webhook/route'))
})

beforeEach(() => reset())

function assertPaidByLink() {
  assert.equal(order.status, 'BILLED')
  assert.equal(order.billingMethod, 'PAYMENT_LINK')
  assert.equal(order.squarePaymentId, 'LINK-PAY')
  assert.equal(order.totalInCents, TOTAL)
}

describe('the five-minute check', () => {
  test('marks an order paid once its link is paid', async () => {
    square.linkPayment = 'COMPLETED'
    await syncOpenPaymentLinks()
    assertPaidByLink()
  })

  test('leaves an order alone while its link is unpaid', async () => {
    await syncOpenPaymentLinks()
    assert.equal(order.status, 'PAYMENT_FAILED')
    assert.equal(order.squarePaymentLinkId, 'LINK')
  })

  test('does not count a payment that has not completed', async () => {
    square.linkPayment = 'APPROVED'
    await syncOpenPaymentLinks()
    assert.equal(order.status, 'PAYMENT_FAILED')
  })

  test('does not reopen a cancelled order', async () => {
    order.status = 'CANCELLED'
    square.linkPayment = 'COMPLETED'
    await syncOpenPaymentLinks()
    assert.equal(order.status, 'CANCELLED')
  })
})

describe('charging a card when the order has a link', () => {
  test('charges nothing if the link was already paid', async () => {
    square.linkPayment = 'COMPLETED'
    const result = await billOrder(ORDER_ID, 'CARD_ON_FILE')
    assert.equal(result.alreadyPaid, true)
    assert.equal(square.cardCharges, 0)
    assertPaidByLink()
  })

  test('charges nothing if the member pays the link at the same moment', async () => {
    square.payDuringDelete = true
    const result = await billOrder(ORDER_ID, 'CARD_ON_FILE')
    assert.equal(result.alreadyPaid, true)
    assert.equal(square.cardCharges, 0)
    assertPaidByLink()
  })

  test('turns off an unpaid link, then charges the card once', async () => {
    const result = await billOrder(ORDER_ID, 'CARD_ON_FILE')
    assert.equal(result.success, true)
    assert.equal(square.link, false)
    assert.equal(square.cardCharges, 1)
    assert.equal(order.status, 'BILLED')
    assert.equal(order.billingMethod, 'CARD_ON_FILE')
    assert.equal(order.squarePaymentLinkUrl, null)
  })

  test('charging twice in a row only charges once', async () => {
    await billOrder(ORDER_ID, 'CARD_ON_FILE')
    await billOrder(ORDER_ID, 'CARD_ON_FILE')
    assert.equal(square.cardCharges, 1)
  })

  test('a declined card leaves the order unpaid', async () => {
    square.decline = true
    const result = await billOrder(ORDER_ID, 'CARD_ON_FILE')
    assert.equal(result.success, false)
    assert.equal(order.status, 'PAYMENT_FAILED')
  })

  test('refuses to charge, and emails nobody, when Square cannot be reached', async () => {
    square.down = true
    const result = await billOrder(ORDER_ID, 'CARD_ON_FILE')
    assert.equal(result.success, false)
    assert.match(result.error ?? '', /nothing was charged/)
    assert.equal(square.cardCharges, 0)
    assert.equal(emails.length, 0)
    assert.equal(order.squarePaymentLinkId, 'LINK')
  })

  test('keeps the link working when the member has no card', async () => {
    order.member.squareCardId = null
    const result = await billOrder(ORDER_ID, 'CARD_ON_FILE')
    assert.equal(result.error, 'No card on file')
    assert.equal(square.link, true)
    assert.equal(order.squarePaymentLinkId, 'LINK')
  })
})

describe('other ways to bill', () => {
  test('marking paid in person turns off an unpaid link', async () => {
    await billOrder(ORDER_ID, 'IN_PERSON')
    assert.equal(square.link, false)
    assert.equal(order.billingMethod, 'IN_PERSON')
  })

  test('marking paid in person notices the link was already paid', async () => {
    square.linkPayment = 'COMPLETED'
    const result = await billOrder(ORDER_ID, 'IN_PERSON')
    assert.equal(result.alreadyPaid, true)
    assertPaidByLink()
  })

  test('a new link replaces the old one', async () => {
    const result = await billOrder(ORDER_ID, 'PAYMENT_LINK')
    assert.equal(result.paymentLinkUrl, 'https://square.link/new')
    assert.equal(square.link, false)
    assert.equal(order.squarePaymentLinkId, 'NEW-LINK')
  })

  test('a link request sends the email with the pickup details only', async () => {
    order.squarePaymentLinkId = null
    const result = await billOrder(ORDER_ID, 'PAYMENT_LINK')
    assert.equal(result.success, true)
    const [request] = square.linkRequests
    assert.equal(request.pre_populated_data, undefined)
    assert.equal(request.order.fulfillments[0].pickup_details.recipient.email_address, 'member@example.com')
  })
})

describe('the message Square sends when a payment completes', () => {
  const body = JSON.stringify({
    type: 'payment.updated',
    data: { object: { payment: { id: 'LINK-PAY', order_id: 'SQ-ORDER', status: 'COMPLETED' } } },
  })
  const signature = crypto
    .createHmac('sha256', 'webhook-key')
    .update('https://club.example.com/api/square/webhook' + body)
    .digest('base64')
  // The app sees an internal address, not the public one Square signed.
  const send = (sig: string) =>
    webhook(
      new Request('http://localhost:8080/api/square/webhook', {
        method: 'POST',
        body,
        headers: { 'x-square-hmacsha256-signature': sig },
      })
    )

  test('marks the order paid', async () => {
    square.linkPayment = 'COMPLETED'
    assert.equal((await send(signature)).status, 200)
    assertPaidByLink()
  })

  test('is ignored when Square says the link is not paid', async () => {
    assert.equal((await send(signature)).status, 200)
    assert.equal(order.status, 'PAYMENT_FAILED')
  })

  test('is rejected with a bad signature', async () => {
    square.linkPayment = 'COMPLETED'
    assert.equal((await send('forged')).status, 401)
    assert.equal(order.status, 'PAYMENT_FAILED')
  })

  test('asks Square to send it again if the check fails', async () => {
    square.down = true
    assert.equal((await send(signature)).status, 500)
    assert.equal(order.status, 'PAYMENT_FAILED')
  })
})
