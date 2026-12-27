import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { authOptions } from '@/lib/auth'
import { MAX_TAP_NAME_LENGTH, MAX_TAP_NOTE_LENGTH, TAP_COUNT } from '@/lib/taps'
import { TapError, updateTap } from '@/services/taps'

const numberSchema = z.coerce.number().int().min(1).max(TAP_COUNT)

const bodySchema = z.object({
  kicked: z.boolean(),
  expectedTappedAt: z.string().datetime().nullable(),
  pour: z
    .object({
      productId: z.string().min(1).optional(),
      otherName: z.string().trim().min(1).max(MAX_TAP_NAME_LENGTH).optional(),
      note: z.string().trim().max(MAX_TAP_NOTE_LENGTH).optional(),
    })
    .refine((p) => Boolean(p.productId) !== Boolean(p.otherName), { message: 'Pick a cider or type a name.' })
    .nullable(),
})

// PUT /api/admin/taps/[number] — kick, fill, correct or empty one tap.
// Only a kick sends email.
export async function PUT(req: Request, { params }: { params: { number: string } }) {
  const session = await getServerSession(authOptions)
  if (session?.user.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const number = numberSchema.safeParse(params.number)
  if (!number.success) return NextResponse.json({ error: 'There is no such tap.' }, { status: 404 })

  const parsed = bodySchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid request' }, { status: 400 })
  }

  const { kicked, pour, expectedTappedAt } = parsed.data
  try {
    const result = await updateTap(number.data, {
      kicked,
      pour,
      expectedTappedAt: expectedTappedAt ? new Date(expectedTappedAt) : null,
    })
    return NextResponse.json(result)
  } catch (error) {
    if (error instanceof TapError) return NextResponse.json({ error: error.message }, { status: 409 })
    throw error
  }
}
