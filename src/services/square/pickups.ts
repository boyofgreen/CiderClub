import { prisma } from '@/lib/prisma'
import { squareClient } from '@/lib/square'

/**
 * The team marks orders picked up in Square. Copy those marks onto our orders.
 *
 * Only pickedUpAt is set. Status stays as it is, so a paid order still counts as
 * paid and can't be charged again. Pass `since` to look only at Square orders
 * updated from then on; leave it out to go through all of them.
 */
export async function syncPickups(since?: Date): Promise<number> {
  const locationId = process.env.SQUARE_LOCATION_ID
  if (!locationId) return 0

  let marked = 0
  let cursor: string | undefined
  do {
    const page = await squareClient.orders.search({
      locationIds: [locationId],
      cursor,
      query: {
        filter: {
          // Square completes an order once it is both paid and handed over. A
          // declined card leaves an unpaid order behind with the same reference,
          // and clearing one of those out must not count as a pickup.
          stateFilter: { states: ['COMPLETED'] },
          fulfillmentFilter: { fulfillmentTypes: ['PICKUP'], fulfillmentStates: ['COMPLETED'] },
          ...(since ? { dateTimeFilter: { updatedAt: { startAt: since.toISOString() } } } : {}),
        },
        sort: { sortField: 'UPDATED_AT', sortOrder: 'ASC' },
      },
    })

    for (const squareOrder of page.orders ?? []) {
      const pickup = squareOrder.fulfillments?.find((f) => f.type === 'PICKUP' && f.state === 'COMPLETED')
      if (!squareOrder.referenceId || !pickup) continue
      const pickedUpAt = pickup.pickupDetails?.pickedUpAt ?? squareOrder.closedAt
      // Orders from Square's own store carry their own references and match nothing.
      const { count } = await prisma.order.updateMany({
        where: {
          id: squareOrder.referenceId,
          pickedUpAt: null,
          status: { not: 'CANCELLED' },
          fulfillment: { not: 'SHIP' },
        },
        data: { pickedUpAt: pickedUpAt ? new Date(pickedUpAt) : new Date() },
      })
      marked += count
    }
    cursor = page.cursor
  } while (cursor)

  if (marked > 0) console.log(`[pickups] ${marked} order(s) marked picked up from Square`)
  return marked
}
