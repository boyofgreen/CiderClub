import { NextResponse } from 'next/server'
import crypto from 'crypto'
import { prisma } from '@/lib/prisma'
import { squareClient } from '@/lib/square'
import { appUrl } from '@/lib/resend'
import { syncPaymentLink } from '@/services/square/paymentLinks'

const SQUARE_WEBHOOK_SIGNATURE_KEY = process.env.SQUARE_WEBHOOK_SIGNATURE_KEY ?? ''

// Square signs the public URL it was given. Behind the host's proxy req.url can
// be an internal address, so check the public ones too.
function isValidSquareSignature(body: string, signature: string, req: Request): boolean {
  const path = new URL(req.url).pathname
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host')
  const urls = [req.url, `${appUrl.replace(/\/$/, '')}${path}`, ...(host ? [`https://${host}${path}`] : [])]
  const given = Buffer.from(signature)
  return urls.some((url) => {
    const expected = Buffer.from(
      crypto.createHmac('sha256', SQUARE_WEBHOOK_SIGNATURE_KEY).update(url + body).digest('base64')
    )
    return expected.length === given.length && crypto.timingSafeEqual(expected, given)
  })
}

interface SquarePaymentEvent {
  type?: string
  data?: { object?: { payment?: { order_id?: string; status?: string } } }
}

// The event is only a prompt to look: syncPaymentLink asks Square whether the
// link was really paid, so nothing in the body is trusted to mark an order paid.
export async function POST(req: Request) {
  const rawBody = await req.text()
  const signature = req.headers.get('x-square-hmacsha256-signature') ?? ''

  if (SQUARE_WEBHOOK_SIGNATURE_KEY && !isValidSquareSignature(rawBody, signature, req)) {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 })
  }

  let event: SquarePaymentEvent | null
  try {
    event = JSON.parse(rawBody)
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const payment = event?.data?.object?.payment
  if (
    (event?.type === 'payment.updated' || event?.type === 'payment.created') &&
    payment?.status === 'COMPLETED' &&
    payment.order_id
  ) {
    try {
      // Our order id is the reference on the Square order, not on the payment.
      const { order: squareOrder } = await squareClient.orders.get({ orderId: payment.order_id })
      const order = squareOrder?.referenceId
        ? await prisma.order.findUnique({ where: { id: squareOrder.referenceId }, select: { id: true } })
        : null
      if (order) await syncPaymentLink(order.id)
    } catch (err) {
      // A 500 makes Square send the event again later.
      console.error('[square webhook] payment check failed:', err)
      return NextResponse.json({ error: 'Could not check payment' }, { status: 500 })
    }
  }

  return NextResponse.json({ ok: true })
}
