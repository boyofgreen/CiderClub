import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { markdownToHtml } from '@/lib/markdown'
import { baseTemplate, interpolate } from '@/lib/emailTemplates'
import { newsletterLetterhead } from '@/services/newsletter'

// POST { bodyMarkdown, audience } → { html } — the email exactly as it will be
// sent (letterhead, layout blocks, sample personalization), for the editor preview.
export async function POST(req: Request) {
  const session = await getServerSession(authOptions)
  if (session?.user.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }
  const { bodyMarkdown, audience } = await req.json().catch(() => ({}))
  const body = interpolate(markdownToHtml(typeof bodyMarkdown === 'string' ? bodyMarkdown : ''), {
    firstName: 'Jane',
    lastName: 'Doe',
    email: 'jane@example.com',
  })
  const html = audience === 'CUSTOMERS' ? newsletterLetterhead(body, '#') : baseTemplate(body)
  return NextResponse.json({ html })
}
