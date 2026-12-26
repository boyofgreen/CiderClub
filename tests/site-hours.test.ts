import { beforeEach, before, test } from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_HOURS, HoursError, applyHoursChange, openDaysPhrase, parseHours, specialRows, todayInTexas, weeklyRows,
} from '@/lib/hours'

// A settings table in memory. src/lib/prisma.ts reuses a client it finds here.
const saved = new Map<string, string>()
let down = false
;(globalThis as any).prisma = {
  setting: {
    findUnique: async ({ where }: any) => {
      if (down) throw new Error('database down')
      return saved.has(where.key) ? { key: where.key, value: saved.get(where.key) } : null
    },
    upsert: async ({ create }: any) => { saved.set(create.key, create.value) },
    deleteMany: async ({ where }: any) => { saved.delete(where.key) },
  },
}

let api: typeof import('@/app/api/site/hours/route')
let service: typeof import('@/services/siteHours')
let key: string

before(async () => {
  api = await import('@/app/api/site/hours/route')
  service = await import('@/services/siteHours')
})

beforeEach(async () => {
  saved.clear()
  down = false
  key = await service.createAssistantKey()
})

const TODAY = '2026-12-26'
const change = (body: unknown) => applyHoursChange(DEFAULT_HOURS, body, TODAY)

function request(body?: unknown, bearer: string | null = key) {
  return new Request('https://example.com/api/site/hours', {
    method: body === undefined ? 'GET' : 'PATCH',
    headers: bearer ? { authorization: `Bearer ${bearer}` } : {},
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  })
}

test('the starting hours read as they did before', () => {
  assert.deepEqual(weeklyRows(DEFAULT_HOURS).map((r) => [r.label, r.hours]), [
    ['Sunday – Tuesday', 'Closed'],
    ['Wednesday', '4PM – 8PM'],
    ['Thursday', '4PM – 8PM'],
    ['Friday', '4PM – 9PM'],
    ['Saturday', '2PM – 9PM'],
  ])
  assert.equal(openDaysPhrase(DEFAULT_HOURS), 'Wednesday through Saturday')
})

test('reads the ways people write hours', () => {
  const expected = { open: '16:00', close: '20:30' }
  for (const text of ['4PM - 8:30PM', '4pm–8:30pm', '4 pm to 8:30 pm', '16:00-20:30']) {
    assert.deepEqual(parseHours(text, 'friday'), expected, text)
  }
  assert.equal(parseHours('Closed', 'friday'), null)
  assert.deepEqual(parseHours('12PM - 12AM', 'friday'), { open: '12:00', close: '00:00' })
  assert.deepEqual(parseHours('6PM - 1AM', 'friday'), { open: '18:00', close: '01:00' })
})

test('refuses hours that are unclear or impossible', () => {
  for (const text of ['4 - 8', '4-8PM', '9PM - 4PM', '4PM - 4PM', '13PM - 14PM', '25:00 - 26:00', 'late', '', null, 4]) {
    assert.throws(() => parseHours(text, 'friday'), HoursError, String(text))
  }
})

test('a change touches only the days it names', () => {
  const next = change({ weekly: { Friday: '4PM - 10PM' } })
  assert.deepEqual(next.weekly, { ...DEFAULT_HOURS.weekly, friday: { open: '16:00', close: '22:00' } })
})

test('special dates can be added, replaced and removed, and past ones drop off', () => {
  const start = { ...DEFAULT_HOURS, special: [{ date: '2026-12-01', hours: null }, { date: '2026-12-31', hours: null }] }
  const next = applyHoursChange(start, {
    special: { '2027-01-01': { hours: 'closed', note: ' New  Year ' }, '2026-12-31': { hours: '2PM - 10PM' } },
  }, TODAY)
  assert.deepEqual(next.special, [
    { date: '2026-12-31', hours: { open: '14:00', close: '22:00' } },
    { date: '2027-01-01', hours: null, note: 'New Year' },
  ])
  assert.deepEqual(specialRows(next, '2027-01-01').map((r) => r.label), ['Friday, January 1 · New Year'])
  assert.deepEqual(applyHoursChange(next, { special: { '2026-12-31': null } }, TODAY).special.map((s) => s.date), ['2027-01-01'])
})

test('refuses changes it does not understand', () => {
  for (const body of [
    null, [], {}, { weekly: {} }, { phone: '555' }, { weekly: { fri: 'closed' } }, { weekly: 'closed' },
    { special: { '2026-02-30': { hours: 'closed' } } }, { special: { '12/31/2026': { hours: 'closed' } } },
    { special: { '2026-12-25': { hours: 'closed' } } }, { special: { '2026-12-31': 'closed' } },
    { special: { '2026-12-31': { note: 'no hours' } } }, { special: { '2026-12-31': { hours: 'closed', note: 'x'.repeat(61) } } },
  ]) {
    assert.throws(() => change(body), HoursError, JSON.stringify(body))
  }
})

test('open days read naturally for any week', () => {
  const week = (...open: string[]) => ({
    special: [],
    weekly: Object.fromEntries(Object.keys(DEFAULT_HOURS.weekly).map((d) => [d, open.includes(d) ? { open: '16:00', close: '20:00' } : null])) as any,
  })
  assert.equal(openDaysPhrase(week()), null)
  assert.equal(openDaysPhrase(week('friday')), 'Friday')
  assert.equal(openDaysPhrase(week('friday', 'saturday')), 'Friday and Saturday')
  assert.equal(openDaysPhrase(week('friday', 'saturday', 'sunday')), 'Friday through Sunday')
  assert.equal(openDaysPhrase(week('monday', 'wednesday', 'friday')), 'Monday, Wednesday and Friday')
  assert.equal(openDaysPhrase(week(...Object.keys(DEFAULT_HOURS.weekly))), 'every day')
})

test('the date follows Texas time', () => {
  assert.equal(todayInTexas(new Date('2027-01-01T05:59:00Z')), '2026-12-31')
  assert.equal(todayInTexas(new Date('2027-01-01T06:01:00Z')), '2027-01-01')
})

test('only the current key gets in', async () => {
  const body = { weekly: { friday: 'closed' } }
  assert.equal((await api.GET(request())).status, 200)
  for (const bad of [null, 'wrong', saved.get('assistantKeyHash')!]) {
    assert.equal((await api.GET(request(undefined, bad))).status, 401)
    assert.equal((await api.PATCH(request(body, bad))).status, 401)
  }
  const old = key
  key = await service.createAssistantKey()
  assert.equal((await api.PATCH(request(body, old))).status, 401)
  await service.removeAssistantKey()
  assert.equal((await api.PATCH(request(body))).status, 401)
  assert.equal(saved.has('siteHours'), false)
})

test('a change is saved, shown and reported with what it replaced', async () => {
  const res = await api.PATCH(request({ weekly: { friday: '4PM - 10PM' } }))
  assert.equal(res.status, 200)
  const data = await res.json()
  assert.equal(data.hours.weekly.friday, '4PM – 10PM')
  assert.equal(data.previous.weekly.friday, '4PM – 9PM')
  assert.equal((await service.getSiteHours()).weekly.friday?.close, '22:00')
  // What the API reports can be sent straight back
  assert.equal((await api.PATCH(request(data.previous))).status, 200)
  assert.deepEqual((await service.getSiteHours()).weekly, DEFAULT_HOURS.weekly)
})

test('a mistake changes nothing and says what to fix', async () => {
  const res = await api.PATCH(request({ weekly: { friday: '4PM - 10PM', saturday: 'late' } }))
  assert.equal(res.status, 400)
  assert.match((await res.json()).error, /saturday: could not read "late"/)
  assert.equal((await api.PATCH(request('not json'))).status, 400)
  assert.equal(saved.has('siteHours'), false)
})

test('the website keeps the last hours if the database is down', async () => {
  await api.PATCH(request({ weekly: { sunday: '1PM - 5PM' } }))
  await service.getSiteHours()
  down = true
  assert.equal((await service.getSiteHours()).weekly.sunday?.open, '13:00')
})
