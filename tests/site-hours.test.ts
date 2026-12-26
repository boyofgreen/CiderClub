import { beforeEach, before, test } from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_HOURS, HoursError, activeNotice, applyHoursChange, openDaysPhrase, parseHours, specialRows, todayInTexas, weeklyRows,
} from '@/lib/hours'

// A settings table in memory. src/lib/prisma.ts reuses a client it finds here.
const saved = new Map<string, string>()
let versions: any[] = []
let down = false
;(globalThis as any).prisma = {
  setting: {
    findUnique: async ({ where }: any) => {
      return saved.has(where.key) ? { key: where.key, value: saved.get(where.key) } : null
    },
    upsert: async ({ create }: any) => { saved.set(create.key, create.value) },
    deleteMany: async ({ where }: any) => { saved.delete(where.key) },
  },
  siteHoursVersion: {
    findFirst: async () => {
      if (down) throw new Error('database down')
      return versions[versions.length - 1] ?? null
    },
    findUnique: async ({ where }: any) => versions.find((v) => v.version === where.version) ?? null,
    findMany: async ({ take }: any) => [...versions].reverse().slice(0, take),
    create: async ({ data }: any) => {
      if (versions.some((v) => v.version === data.version)) throw Object.assign(new Error('duplicate'), { code: 'P2002' })
      versions.push({ reason: null, createdAt: new Date(), ...data, data: JSON.parse(JSON.stringify(data.data)) })
    },
  },
}

let api: typeof import('@/app/api/site/hours/route')
let history: typeof import('@/app/api/site/hours/history/route')
let service: typeof import('@/services/siteHours')
let key: string

before(async () => {
  api = await import('@/app/api/site/hours/route')
  history = await import('@/app/api/site/hours/history/route')
  service = await import('@/services/siteHours')
})

beforeEach(async () => {
  saved.clear()
  versions = []
  down = false
  key = await service.createAssistantKey()
})

const TODAY = '2026-12-26'
const change = (body: unknown) => applyHoursChange(DEFAULT_HOURS, body, TODAY)

function request(body?: unknown, bearer: string | null = key, query = '') {
  return new Request(`https://example.com/api/site/hours${query}`, {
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
    { special: { '2026-12-31': { note: 'no hours' } } }, { special: { '2026-12-31': { hours: 'closed', label: 'x' } } },
    { notice: 'hello' }, { notice: { title: 'x', ends_on: '2027-01-01' } }, { notice: { body: 'x' } },
    { notice: { body: 'x', starts_on: '2027-01-02', ends_on: '2027-01-01' } }, { notice: { body: 'x'.repeat(241), ends_on: '2027-01-01' } },
    { notice: { body: 'x', starts_on: '2026-12-01', ends_on: '2026-12-25' } }, { special: { '2026-12-31': { hours: 'closed', note: 'x'.repeat(61) } } },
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
  assert.equal(versions.length, 0)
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
  assert.equal(versions.length, 0)
})

test('the website keeps the last hours if the database is down', async () => {
  await api.PATCH(request({ weekly: { sunday: '1PM - 5PM' } }))
  await service.getSiteHours()
  down = true
  assert.equal((await service.getSiteHours()).weekly.sunday?.open, '13:00')
})

test('special dates show from two weeks ahead, with matching days in a row on one line', () => {
  const next = change({
    special: {
      '2026-12-27': { hours: 'closed' }, '2026-12-28': { hours: 'closed' }, '2026-12-29': { hours: 'closed' },
      '2026-12-31': { hours: 'closed' }, '2027-01-01': { hours: 'closed', note: "New Year's Day" },
      '2027-01-09': { hours: '1PM - 5PM' }, '2027-01-10': { hours: 'closed' },
    },
  })
  assert.deepEqual(specialRows(next, TODAY).map((r) => r.label), [
    'Sunday, December 27 – Tuesday, December 29', 'Thursday, December 31', "Friday, January 1 · New Year's Day", 'Saturday, January 9',
  ])
  assert.equal(next.special.length, 7)
})

test('a notice shows only on its dates, and stays until it is changed', () => {
  const next = change({ notice: { title: 'Holiday hours', body: 'Come by.', starts_on: '2026-12-27', ends_on: '2027-01-01' } })
  assert.equal(activeNotice(next, '2026-12-26'), null)
  assert.equal(activeNotice(next, '2026-12-27')?.body, 'Come by.')
  assert.equal(activeNotice(next, '2027-01-01')?.body, 'Come by.')
  assert.equal(activeNotice(next, '2027-01-02'), null)
  assert.equal(applyHoursChange(next, { weekly: { friday: 'closed' } }, TODAY).notice?.body, 'Come by.')
  assert.equal(applyHoursChange(next, { notice: null }, TODAY).notice, null)
})

test('a dry run says what would change and saves nothing', async () => {
  const body = { weekly: { friday: '4PM - 10PM' } }
  const preview = await (await api.PATCH(request(body, key, '?dry_run=true'))).json()
  assert.equal(preview.published, false)
  assert.equal(preview.version, 1)
  assert.deepEqual(preview.changes, ['Every Friday: 4PM – 9PM → 4PM – 10PM'])
  assert.equal(versions.length, 0)
  // A misspelled dry run must not publish
  for (const query of ['?dryrun=true', '?dry_run=yes', '?dry_run', '?dry_run=true&x=1']) {
    assert.equal((await api.PATCH(request(body, key, query))).status, 400, query)
  }
  assert.equal(versions.length, 0)
  assert.equal((await (await api.PATCH(request(body))).json()).published, true)
  assert.equal(versions.length, 1)
})

test('a change based on an old version is refused', async () => {
  const change = (friday: string, expected_version: number) => api.PATCH(request({ weekly: { friday }, expected_version }))
  assert.equal((await change('4PM - 10PM', 0)).status, 200)
  const stale = await change('4PM - 11PM', 0)
  assert.equal(stale.status, 409)
  assert.match((await stale.json()).error, /current version is 1/)
  // Two at the same moment: one wins
  const both = await Promise.all([change('4PM - 11PM', 1), change('5PM - 11PM', 1)])
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409])
  assert.equal(versions.length, 2)
})

test('sending the same change twice makes one version', async () => {
  await api.PATCH(request({ weekly: { friday: '4PM - 10PM' } }))
  const again = await (await api.PATCH(request({ weekly: { friday: '4PM - 10PM' } }))).json()
  assert.deepEqual([again.published, again.version, again.changes], [false, 1, []])
  assert.equal(versions.length, 1)
})

test('earlier versions are listed and can be restored', async () => {
  await api.PATCH(request({ weekly: { friday: '4PM - 10PM' }, reason: 'Longer Fridays' }))
  await api.PATCH(request({ weekly: { friday: 'closed' } }))
  const { versions: list } = await (await history.GET(request())).json()
  assert.deepEqual(list.map((v: any) => [v.version, v.reason]), [[2, null], [1, 'Longer Fridays'], [0, 'The hours the website started with']])
  assert.equal((await history.GET(request(undefined, 'wrong'))).status, 401)

  const back = await (await api.PATCH(request({ restore_version: 1 }))).json()
  assert.deepEqual([back.version, back.hours.weekly.friday], [3, '4PM – 10PM'])
  assert.equal((await api.PATCH(request({ restore_version: 0 }))).status, 200)
  assert.deepEqual((await service.getSiteHours()).weekly, DEFAULT_HOURS.weekly)
  assert.equal((await api.PATCH(request({ restore_version: 9 }))).status, 400)
  assert.equal((await api.PATCH(request({ restore_version: 1, weekly: { friday: 'closed' } }))).status, 400)
})
