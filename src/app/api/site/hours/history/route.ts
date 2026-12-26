import { NextResponse } from 'next/server'
import { hoursHistory, isAssistantRequest } from '@/services/siteHours'
import { unauthorized } from '../unauthorized'

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  if (!(await isAssistantRequest(req))) return unauthorized()
  return NextResponse.json(await hoursHistory())
}
