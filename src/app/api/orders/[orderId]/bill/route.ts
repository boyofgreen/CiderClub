import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { billOrder } from '@/services/billing'

export async function POST(
  req: Request,
  { params }: { params: { orderId: string } }
) {
  const session = await getServerSession(authOptions)
  if (session?.user.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const body = await req.json().catch(() => ({}))
  const { method, cardId } = body
  if (!['CARD_ON_FILE', 'PAYMENT_LINK', 'IN_PERSON'].includes(method)) {
    return NextResponse.json({ error: 'Invalid billing method' }, { status: 400 })
  }

  if (cardId !== undefined && (typeof cardId !== 'string' || method !== 'CARD_ON_FILE')) {
    return NextResponse.json({ error: 'cardId only applies to a card-on-file charge' }, { status: 400 })
  }

  try {
    const result = await billOrder(params.orderId, method, { cardId })
    if (!result.success) {
      return NextResponse.json({ error: result.error ?? 'Billing failed' }, { status: 400 })
    }
    return NextResponse.json({ ok: true, ...result })
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 })
  }
}
