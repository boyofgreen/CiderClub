import { before, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'

Object.assign(process.env, { RESEND_API_KEY: 're_test', NEXT_PUBLIC_APP_URL: 'https://club.example.com' })

// Resend, in memory. Addresses in `rejected` fail.
let emails: any[] = []
let rejected: string[] = []
globalThis.fetch = (async (_url: any, init: any) => {
  const body = JSON.parse(init.body)
  if (rejected.includes(body.to)) {
    return new Response(JSON.stringify({ name: 'validation_error', message: 'bad' }), { status: 422 })
  }
  emails.push(body)
  return new Response(JSON.stringify({ id: 'email-1' }), { status: 200 })
}) as typeof fetch

// The tables used here, in memory. src/lib/prisma.ts reuses a client it finds here.
let rows: any[] = []
let down = false
const products: any[] = [
  { id: 'pink', name: 'The Pinkerton', imageUrl: 'https://img/pink.png' },
  { id: 'gala', name: 'Gala', imageUrl: null },
]
;(globalThis as any).prisma = {
  setting: { findUnique: async () => ({ value: 'jb@example.com, june@example.com' }) },
  emailLog: { create: async () => ({}) },
  product: { findUnique: async ({ where }: any) => products.find((p) => p.id === where.id) ?? null },
  tap: {
    createMany: async ({ data }: any) => {
      for (const d of data) {
        if (!rows.some((r) => r.number === d.number)) rows.push({ productId: null, name: null, note: null, tappedAt: null, ...d })
      }
    },
    findUnique: async ({ where }: any) => ({ ...rows.find((r) => r.number === where.number) }),
    updateMany: async ({ where, data }: any) => {
      const row = rows.find((r) => r.number === where.number)
      if ((row?.tappedAt?.getTime() ?? null) !== (where.tappedAt?.getTime() ?? null)) return { count: 0 }
      Object.assign(row, data)
      return { count: 1 }
    },
    findMany: async () => {
      if (down) throw new Error('database down')
      return [...rows]
        .sort((a, b) => a.number - b.number)
        .map((r) => ({ ...r, product: products.find((p) => p.id === r.productId) ?? null }))
    },
  },
}

let taps: typeof import('@/services/taps')
before(async () => {
  taps = await import('@/services/taps')
})
beforeEach(() => {
  rows = []
  emails = []
  rejected = []
  down = false
})

const PINK_ON = new Date('2026-12-01T18:00:00Z')
const pinkOnTapTwo = () => rows.push({ number: 2, productId: 'pink', name: 'The Pinkerton', note: 'Dry', tappedAt: PINK_ON })

test('filling an empty tap puts it on the website and emails nobody', async () => {
  assert.equal(await taps.getPublicTaps(), null)
  await taps.updateTap(2, { kicked: false, pour: { productId: 'pink', note: 'Dry' }, expectedTappedAt: null })
  assert.deepEqual(await taps.getPublicTaps(), [
    { number: 2, name: 'The Pinkerton', note: 'Dry', imageUrl: 'https://img/pink.png' },
  ])
  assert.equal(emails.length, 0)
})

test('a kick with a replacement emails everyone and swaps the website', async () => {
  pinkOnTapTwo()
  const result = await taps.updateTap(2, { kicked: true, pour: { otherName: 'Guest <Cider>' }, expectedTappedAt: PINK_ON })
  assert.deepEqual(result, { emailed: ['jb@example.com', 'june@example.com'], failed: [] })
  assert.equal(emails[0].subject, 'Tap 2: The Pinkerton kicked, Guest <Cider> now on')
  assert.match(emails[0].html, /Guest &lt;Cider&gt;/)
  assert.equal((await taps.getPublicTaps())?.[0].name, 'Guest <Cider>')
  assert.ok(rows[0].tappedAt > PINK_ON)
})

test('a kick without a replacement empties the tap', async () => {
  pinkOnTapTwo()
  await taps.updateTap(2, { kicked: true, pour: null, expectedTappedAt: PINK_ON })
  assert.equal(emails[0].subject, 'Tap 2: The Pinkerton kicked, tap is empty')
  assert.deepEqual(await taps.getPublicTaps(), [])
})

test('the same cider again is a fresh keg', async () => {
  pinkOnTapTwo()
  await taps.updateTap(2, { kicked: true, pour: { productId: 'pink' }, expectedTappedAt: PINK_ON })
  assert.equal(emails[0].subject, 'Tap 2: The Pinkerton kicked, fresh keg on')
})

test('a double click kicks once', async () => {
  pinkOnTapTwo()
  const kick = () => taps.updateTap(2, { kicked: true, pour: { productId: 'gala' }, expectedTappedAt: PINK_ON })
  const results = await Promise.allSettled([kick(), kick()])
  assert.deepEqual(results.map((r) => r.status).sort(), ['fulfilled', 'rejected'])
  assert.equal(emails.length, 2) // one kick, two people
})

test('a correction keeps the date and emails nobody', async () => {
  pinkOnTapTwo()
  await taps.updateTap(2, { kicked: false, pour: { productId: 'gala' }, expectedTappedAt: PINK_ON })
  assert.equal(rows[0].name, 'Gala')
  assert.deepEqual(rows[0].tappedAt, PINK_ON)
  assert.equal(emails.length, 0)
})

test('an address that fails is reported and does not stop the others', async () => {
  pinkOnTapTwo()
  rejected = ['june@example.com']
  const result = await taps.updateTap(2, { kicked: true, pour: null, expectedTappedAt: PINK_ON })
  assert.deepEqual(result, { emailed: ['jb@example.com'], failed: ['june@example.com'] })
})

test('the website keeps the last list if the database is down', async () => {
  pinkOnTapTwo()
  const list = await taps.getPublicTaps()
  down = true
  assert.deepEqual(await taps.getPublicTaps(), list)
})
