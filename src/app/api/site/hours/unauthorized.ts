import { NextResponse } from 'next/server'

export const unauthorized = () =>
  NextResponse.json({ error: 'Missing or wrong key. Send it as "Authorization: Bearer <key>".' }, { status: 401 })
