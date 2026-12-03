import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { syncNewsletterContacts } from '@/services/newsletter'

// The first sync adds a few hundred contacts to Resend at its rate limit
export const maxDuration = 300

// POST — refresh the newsletter list from Square and push changes to Resend
export async function POST() {
  const session = await getServerSession(authOptions)
  if (session?.user.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }
  try {
    return NextResponse.json({ ok: true, ...(await syncNewsletterContacts()) })
  } catch (err) {
    console.error('[newsletter-sync] Failed:', err)
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Sync failed' }, { status: 500 })
  }
}
