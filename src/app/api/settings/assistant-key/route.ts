import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { createAssistantKey, hasAssistantKey, removeAssistantKey } from '@/services/siteHours'

async function isAdmin() {
  return (await getServerSession(authOptions))?.user.role === 'ADMIN'
}

const forbidden = () => NextResponse.json({ error: 'Forbidden' }, { status: 403 })

export async function GET() {
  if (!(await isAdmin())) return forbidden()
  return NextResponse.json({ active: await hasAssistantKey() })
}

/** Makes a new key and returns it. This is the only time it can be seen. */
export async function POST() {
  if (!(await isAdmin())) return forbidden()
  return NextResponse.json({ key: await createAssistantKey() })
}

export async function DELETE() {
  if (!(await isAdmin())) return forbidden()
  await removeAssistantKey()
  return NextResponse.json({ active: false })
}
