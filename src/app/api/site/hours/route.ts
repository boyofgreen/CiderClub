import { NextResponse } from 'next/server'
import { HoursError } from '@/lib/hours'
import { HoursConflict, changeSiteHours, currentHours, isAssistantRequest } from '@/services/siteHours'
import { unauthorized } from './unauthorized'

// Lets the owner's AI assistant read and change the tasting room hours, and
// nothing else. The key is made in Admin → Settings.

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  if (!(await isAssistantRequest(req))) return unauthorized()
  return NextResponse.json(await currentHours())
}

/** Anything but a clear yes or no is refused, so a misspelled preview never publishes. */
function readDryRun(url: string): boolean {
  const params = Array.from(new URL(url).searchParams)
  if (params.length === 0) return false
  const [[name, value]] = params
  if (params.length > 1 || name !== 'dry_run' || (value !== 'true' && value !== 'false')) {
    throw new HoursError('The only option in the address is ?dry_run=true. Nothing was changed.')
  }
  return value === 'true'
}

export async function PATCH(req: Request) {
  if (!(await isAssistantRequest(req))) return unauthorized()
  const body = await req.json().catch(() => null)
  try {
    return NextResponse.json(await changeSiteHours(body, readDryRun(req.url)))
  } catch (error) {
    if (error instanceof HoursError) return NextResponse.json({ error: error.message }, { status: 400 })
    if (error instanceof HoursConflict) return NextResponse.json({ error: error.message }, { status: 409 })
    throw error
  }
}
