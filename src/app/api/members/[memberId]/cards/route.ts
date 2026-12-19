import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { squareClient, formatSquareError } from '@/lib/square'
import { createSquareCustomer } from '@/services/square/customers'
import { listMemberCards } from '@/services/square/cards'

// Staff-side card management for a member: see every card on file, add a new
// one at the counter, pick which card is the default, and remove old ones.

type Params = { params: { memberId: string } }

async function requireAdmin() {
  const session = await getServerSession(authOptions)
  return session?.user.role === 'ADMIN'
}

// GET — every active card on file, default first
export async function GET(_req: Request, { params }: Params) {
  if (!(await requireAdmin())) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const member = await prisma.member.findUnique({ where: { id: params.memberId } })
  if (!member) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  try {
    const cards = await listMemberCards(member)
    return NextResponse.json({
      cards,
      // The saved default no longer exists in Square (disabled or removed there)
      defaultMissing: !!member.squareCardId && !cards.some((c) => c.isDefault),
    })
  } catch (err) {
    console.error('[admin cards] list failed:', err)
    return NextResponse.json({ error: formatSquareError(err) }, { status: 502 })
  }
}

// POST { sourceId, cardholderName?, makeDefault? } — save a card tokenized by
// the Square Web Payments SDK on the admin's screen
export async function POST(req: Request, { params }: Params) {
  if (!(await requireAdmin())) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const { sourceId, cardholderName, makeDefault = true } = await req.json().catch(() => ({}))
  if (!sourceId) return NextResponse.json({ error: 'sourceId is required' }, { status: 400 })

  const member = await prisma.member.findUnique({
    where: { id: params.memberId },
    include: { plan: true },
  })
  if (!member) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  let customerId = member.squareCustomerId
  if (!customerId) {
    try {
      customerId = await createSquareCustomer(member, member.plan.name, member.joinedAt)
    } catch (err) {
      return NextResponse.json({ error: 'Could not create Square customer: ' + String(err) }, { status: 500 })
    }
  }

  try {
    const response = await squareClient.cards.create({
      idempotencyKey: `admin-card-${member.id}-${Date.now()}`,
      sourceId,
      card: {
        customerId,
        ...(cardholderName ? { cardholderName: String(cardholderName).slice(0, 96) } : {}),
      },
    })
    const cardId = response.card?.id
    if (!cardId) throw new Error('No card ID returned from Square')

    // A member with no default always gets the new card as default
    if (makeDefault || !member.squareCardId) {
      await prisma.member.update({ where: { id: member.id }, data: { squareCardId: cardId } })
    }

    return NextResponse.json({
      ok: true,
      cardId,
      brand: response.card?.cardBrand,
      last4: response.card?.last4,
    })
  } catch (err) {
    console.error('[admin cards] save failed:', err)
    return NextResponse.json({ error: formatSquareError(err) }, { status: 400 })
  }
}

// PATCH { cardId } — make this card the default for billing
export async function PATCH(req: Request, { params }: Params) {
  if (!(await requireAdmin())) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const { cardId } = await req.json().catch(() => ({}))
  if (!cardId) return NextResponse.json({ error: 'cardId is required' }, { status: 400 })

  const member = await prisma.member.findUnique({ where: { id: params.memberId } })
  if (!member) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const cards = await listMemberCards(member).catch(() => null)
  if (!cards) return NextResponse.json({ error: 'Could not reach Square' }, { status: 502 })
  if (!cards.some((c) => c.cardId === cardId)) {
    return NextResponse.json({ error: "That card isn't on file for this member" }, { status: 400 })
  }

  await prisma.member.update({ where: { id: member.id }, data: { squareCardId: cardId } })
  return NextResponse.json({ ok: true })
}

// DELETE ?cardId= — disable a card in Square. If it was the default, the next
// remaining card (if any) becomes the default so billing keeps working.
export async function DELETE(req: Request, { params }: Params) {
  if (!(await requireAdmin())) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const cardId = new URL(req.url).searchParams.get('cardId')
  if (!cardId) return NextResponse.json({ error: 'cardId is required' }, { status: 400 })

  const member = await prisma.member.findUnique({ where: { id: params.memberId } })
  if (!member) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const cards = await listMemberCards(member).catch(() => null)
  if (!cards) return NextResponse.json({ error: 'Could not reach Square' }, { status: 502 })
  if (!cards.some((c) => c.cardId === cardId)) {
    return NextResponse.json({ error: "That card isn't on file for this member" }, { status: 400 })
  }

  try {
    await squareClient.cards.disable({ cardId })
  } catch (err) {
    return NextResponse.json({ error: formatSquareError(err) }, { status: 400 })
  }

  let newDefault: string | null = member.squareCardId
  if (member.squareCardId === cardId || !cards.some((c) => c.cardId === member.squareCardId)) {
    newDefault = cards.find((c) => c.cardId !== cardId)?.cardId ?? null
    await prisma.member.update({ where: { id: member.id }, data: { squareCardId: newDefault } })
  }

  return NextResponse.json({ ok: true, defaultCardId: newDefault })
}
