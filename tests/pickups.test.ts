import { order, square, reset, ORDER_ID } from './fakes'
import { before, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'

let syncPickups: typeof import('@/services/square/pickups').syncPickups

before(async () => {
  ;({ syncPickups } = await import('@/services/square/pickups'))
})

const PICKED_UP = '2026-12-23T22:12:46.950Z'

function pickedUpInSquare(referenceId = ORDER_ID) {
  return {
    id: `SQ-${referenceId}`, location_id: 'LOC', reference_id: referenceId, state: 'COMPLETED',
    fulfillments: [{ type: 'PICKUP', state: 'COMPLETED', pickup_details: { picked_up_at: PICKED_UP } }],
  }
}

beforeEach(() => {
  reset()
  order.status = 'BILLED'
  square.searchPages = [[pickedUpInSquare()]]
})

test('copies the pickup time from Square and leaves the order paid', async () => {
  assert.equal(await syncPickups(), 1)
  assert.equal(order.pickedUpAt.toISOString(), PICKED_UP)
  assert.equal(order.status, 'BILLED')
})

test('asks Square only for paid orders that were handed over', async () => {
  await syncPickups()
  const { filter } = square.searches[0].query
  assert.deepEqual(filter.state_filter.states, ['COMPLETED'])
  assert.deepEqual(filter.fulfillment_filter, { fulfillment_types: ['PICKUP'], fulfillment_states: ['COMPLETED'] })
  assert.equal(filter.date_time_filter, undefined)
})

test('after the first check, asks only for recent changes', async () => {
  await syncPickups(new Date('2026-12-26T00:00:00Z'))
  const { filter, sort } = square.searches[0].query
  assert.equal(filter.date_time_filter.updated_at.start_at, '2026-12-26T00:00:00.000Z')
  assert.equal(sort.sort_field, 'UPDATED_AT')
})

test('reads every page and skips orders that are not ours', async () => {
  square.searchPages = [[pickedUpInSquare('1619376291')], [pickedUpInSquare()]]
  assert.equal(await syncPickups(), 1)
  assert.equal(square.searches.length, 2)
  assert.ok(order.pickedUpAt)
})

test('keeps a pickup time already on the site', async () => {
  const earlier = new Date('2026-12-20T18:00:00Z')
  order.pickedUpAt = earlier
  assert.equal(await syncPickups(), 0)
  assert.equal(order.pickedUpAt, earlier)
})

test('leaves cancelled and shipping orders alone', async () => {
  order.status = 'CANCELLED'
  assert.equal(await syncPickups(), 0)
  order.status = 'BILLED'
  order.fulfillment = 'SHIP'
  assert.equal(await syncPickups(), 0)
  assert.equal(order.pickedUpAt, null)
})

test('reports a failure so the same period is checked again', async () => {
  square.down = true
  await assert.rejects(syncPickups())
  assert.equal(order.pickedUpAt, null)
})
