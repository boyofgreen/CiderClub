import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { resubscribeContact, unsubscribeContact } from '@/services/newsletter'

// PATCH { unsubscribed: boolean } — take someone off the newsletter, or put them back on
export async function PATCH(req: Request, { params }: { params: { contactId: string } }) {
  const session = await getServerSession(authOptions)
  if (session?.user.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }
  const body = await req.json().catch(() => ({}))
  const contact = await prisma.marketingContact.findUnique({ where: { id: params.contactId } })
  if (!contact) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  try {
    if (body.unsubscribed === true) await unsubscribeContact(contact.email, 'ADMIN')
    else if (body.unsubscribed === false) await resubscribeContact(contact.id)
    else return NextResponse.json({ error: 'unsubscribed must be true or false' }, { status: 400 })
    return NextResponse.json({ ok: true })
  } catch (err) {
    console.error('[newsletter-contact] Failed:', err)
    return NextResponse.json({ error: 'Could not update the contact in Resend. Try again.' }, { status: 500 })
  }
}
