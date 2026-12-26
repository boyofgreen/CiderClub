import { NextResponse } from 'next/server'
import { HoursError } from '@/lib/hours'
import { changeSiteHours, currentHours, isAssistantRequest } from '@/services/siteHours'

// Lets the owner's AI assistant read and change the tasting room hours, and
// nothing else. The key is made in Admin → Settings.

export const dynamic = 'force-dynamic'

const unauthorized = () =>
  NextResponse.json(
    { error: 'Missing or wrong key. Send it as "Authorization: Bearer <key>".' },
    { status: 401 },
  )

export async function GET(req: Request) {
  if (!(await isAssistantRequest(req))) return unauthorized()
  return NextResponse.json({ hours: await currentHours() })
}

export async function PATCH(req: Request) {
  if (!(await isAssistantRequest(req))) return unauthorized()
  const change = await req.json().catch(() => null)
  try {
    return NextResponse.json(await changeSiteHours(change))
  } catch (error) {
    if (error instanceof HoursError) return NextResponse.json({ error: error.message }, { status: 400 })
    throw error
  }
}
