import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { MAX_SUPPLY_ITEM_LENGTH, MAX_SUPPLY_NOTES_LENGTH, STANDARD_SUPPLIES } from '@/lib/supplies'
import { sendSupplyRequestEmail } from '@/services/supplies'

const createSchema = z
  .object({
    items: z.array(z.enum(STANDARD_SUPPLIES)).default([]),
    otherItem: z.string().trim().max(MAX_SUPPLY_ITEM_LENGTH).optional(),
    notes: z.string().trim().max(MAX_SUPPLY_NOTES_LENGTH).optional(),
  })
  .refine((d) => d.items.length > 0 || d.otherItem, { message: 'Pick at least one item.' })

// POST /api/admin/supply-requests — add one open request per item.
// and email them to the cider house. Items already on the list are skipped so it
// never shows duplicates.
export async function POST(req: Request) {
  const session = await getServerSession(authOptions)
  if (session?.user.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const parsed = createSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid request' }, { status: 400 })
  }
  const { items, otherItem, notes } = parsed.data

  const open = await prisma.supplyRequest.findMany({ where: { status: 'OPEN' }, select: { item: true } })
  const seen = new Set(open.map((r) => r.item.toLowerCase()))
  const toAdd: string[] = []
  for (const item of otherItem ? [...items, otherItem] : items) {
    const key = item.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    toAdd.push(item)
  }
  if (toAdd.length === 0) {
    return NextResponse.json({ error: 'That is already on the list.' }, { status: 409 })
  }

  const rows = toAdd.map((item) => ({
    item,
    notes: notes || null,
    requestedBy: session.user.name || session.user.email || null,
  }))
  await prisma.supplyRequest.createMany({ data: rows })
  // Never throws; a failed send is logged and flagged on the dashboard
  await sendSupplyRequestEmail(rows)
  return NextResponse.json({ added: toAdd }, { status: 201 })
}
