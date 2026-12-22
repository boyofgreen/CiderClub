import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'

// PATCH /api/admin/supply-requests/[requestId] — mark an open request as purchased
export async function PATCH(_req: Request, { params }: { params: { requestId: string } }) {
  const session = await getServerSession(authOptions)
  if (session?.user.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  // updateMany so a request someone else already handled is a no-op, not an error
  await prisma.supplyRequest.updateMany({
    where: { id: params.requestId, status: 'OPEN' },
    data: {
      status: 'PURCHASED',
      purchasedAt: new Date(),
      purchasedBy: session.user.name || session.user.email || null,
    },
  })
  return NextResponse.json({ ok: true })
}

// DELETE /api/admin/supply-requests/[requestId] — remove a request made by mistake
export async function DELETE(_req: Request, { params }: { params: { requestId: string } }) {
  const session = await getServerSession(authOptions)
  if (session?.user.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  await prisma.supplyRequest.deleteMany({ where: { id: params.requestId, status: 'OPEN' } })
  return NextResponse.json({ ok: true })
}
