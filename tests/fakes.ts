// Stand-ins for Square, Resend and the database, so the real billing code can
// run in tests without touching anything live. Import this before any app code:
// it sets the environment, replaces fetch, and hands the app a fake database.

Object.assign(process.env, {
  SQUARE_ACCESS_TOKEN: 'test',
  SQUARE_ENVIRONMENT: 'sandbox',
  SQUARE_LOCATION_ID: 'LOC',
  SQUARE_WEBHOOK_SIGNATURE_KEY: 'webhook-key',
  RESEND_API_KEY: 're_test',
  NEXT_PUBLIC_APP_URL: 'https://club.example.com',
  NEXTAUTH_SECRET: 'test',
})

export const ORDER_ID = 'order-1'
export const TOTAL = 6917

type Row = Record<string, any>

/** The one order in the fake database. */
export let order: Row
/** Emails the app tried to send. */
export let emails: Row[]

/** Fake Square. Tests set the fields; the app talks to it over fetch. */
export const square = {
  /** Whether the link still exists */
  link: true,
  /** Payment made through the link, if any */
  linkPayment: null as null | 'COMPLETED' | 'APPROVED',
  /** The member pays at the same moment the app turns the link off */
  payDuringDelete: false,
  /** Every request fails */
  down: false,
  /** Card charges are declined */
  decline: false,
  cardCharges: 0,
  linkRequests: [] as Row[],
  /** Pages of orders returned by an order search */
  searchPages: [] as Row[][],
  searches: [] as Row[],
}

export function reset() {
  order = {
    id: ORDER_ID,
    memberId: 'member-1',
    status: 'PAYMENT_FAILED',
    totalInCents: TOTAL,
    fulfillment: 'PICKUP',
    shippingInCents: 0,
    discountPercent: 10,
    billingAttempts: 1,
    billingLockedAt: null,
    pickedUpAt: null,
    squarePaymentId: null,
    squarePaymentLinkId: 'LINK',
    squarePaymentLinkUrl: 'https://square.link/old',
    quarter: { label: '2026-Q4' },
    member: {
      id: 'member-1',
      firstName: 'Test',
      lastName: 'Member',
      email: 'member@example.com',
      squareCustomerId: 'CUST',
      squareCardId: 'CARD',
      plan: { discountPercent: 10 },
    },
    items: [
      { quantity: 3, unitPriceInCents: 2100, product: { name: 'Cider', squareVariationId: 'VAR', priceInCents: 2100 } },
    ],
  }
  emails = []
  Object.assign(square, {
    link: true, linkPayment: null, payDuringDelete: false, down: false, decline: false, cardCharges: 0, linkRequests: [],
    searchPages: [], searches: [],
  })
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

const refused = (code: string) => json({ errors: [{ category: 'API_ERROR', code, detail: code }] }, 400)

function payment(id: string, status: string) {
  return {
    id, status, order_id: 'SQ-ORDER', created_at: '2026-12-26T18:00:00Z', receipt_url: `https://receipt/${id}`,
    amount_money: { amount: TOTAL, currency: 'USD' },
  }
}

globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(input instanceof Request ? input.url : String(input))
  const method = init?.method ?? 'GET'
  const body = typeof init?.body === 'string' ? JSON.parse(init.body) : {}

  if (url.hostname === 'api.resend.com') {
    emails.push(body)
    return json({ id: 'email' })
  }
  if (url.hostname !== 'connect.squareupsandbox.com') throw new Error(`Unexpected request to ${url}`)
  if (square.down) return refused('SERVICE_UNAVAILABLE')

  const route = `${method} ${url.pathname}`
  switch (route) {
    case 'GET /v2/online-checkout/payment-links/LINK':
      return square.link
        ? json({ payment_link: { id: 'LINK', version: 1, order_id: 'SQ-ORDER', url: 'https://square.link/old' } })
        : json({ errors: [{ category: 'INVALID_REQUEST_ERROR', code: 'NOT_FOUND' }] }, 404)
    case 'DELETE /v2/online-checkout/payment-links/LINK':
      square.link = false
      if (square.payDuringDelete) {
        // Square leaves out cancelled_order_id when a payment got in first
        square.linkPayment = 'COMPLETED'
        return json({ id: 'LINK' })
      }
      return json({ id: 'LINK', cancelled_order_id: 'SQ-ORDER' })
    case 'POST /v2/online-checkout/payment-links':
      square.linkRequests.push(body)
      if (body.pre_populated_data?.buyer_email && body.order?.fulfillments?.length) return refused('CONFLICTING_PARAMETERS')
      return json({ payment_link: { id: 'NEW-LINK', version: 1, order_id: 'SQ-NEW', url: 'https://square.link/new' } })
    case 'GET /v2/orders/SQ-ORDER':
      return json({
        order: {
          id: 'SQ-ORDER', location_id: 'LOC', reference_id: ORDER_ID,
          tenders: square.linkPayment ? [{ id: 'LINK-PAY', type: 'CARD', payment_id: 'LINK-PAY' }] : [],
        },
      })
    case 'GET /v2/payments/LINK-PAY':
      return json({ payment: payment('LINK-PAY', square.linkPayment!) })
    case 'POST /v2/orders':
      return json({ order: { id: 'SQ-CARD', location_id: 'LOC', total_money: { amount: TOTAL, currency: 'USD' } } })
    case 'POST /v2/orders/search': {
      square.searches.push(body)
      const page = Number(body.cursor ?? 0)
      return json({
        orders: square.searchPages[page] ?? [],
        ...(page + 1 < square.searchPages.length ? { cursor: String(page + 1) } : {}),
      })
    }
    case 'POST /v2/payments':
      if (square.decline) return refused('CARD_DECLINED')
      square.cardCharges++
      return json({ payment: payment('CARD-PAY', 'COMPLETED') })
    case 'POST /v2/inventory/changes/batch-create':
      return json({})
  }
  throw new Error(`Fake Square has no answer for ${route}`)
}) as typeof fetch

/** Whether the order matches the parts of a Prisma `where` that billing uses. */
function matches(where: Row): boolean {
  const { status } = where
  if (where.id && where.id !== order.id) return false
  if (where.squarePaymentLinkId?.not === null && order.squarePaymentLinkId === null) return false
  if (typeof where.squarePaymentLinkId === 'string' && where.squarePaymentLinkId !== order.squarePaymentLinkId) return false
  if (status?.notIn?.includes(order.status) || (status?.not && status.not === order.status)) return false
  if (where.OR && order.billingLockedAt) return false
  if (where.pickedUpAt === null && order.pickedUpAt !== null) return false
  if (where.fulfillment?.not && where.fulfillment.not === order.fulfillment) return false
  return true
}

function apply(data: Row) {
  for (const [key, value] of Object.entries(data)) {
    order[key] = value?.increment ? order[key] + value.increment : value
  }
}

const orders = {
  findUnique: async ({ where }: Row) => (matches(where) ? { ...order } : null),
  findUniqueOrThrow: async ({ where }: Row) => {
    if (!matches(where)) throw new Error('Order not found')
    return { ...order }
  },
  findMany: async ({ where }: Row) => (matches(where) ? [{ ...order }] : []),
  update: async ({ data }: Row) => { apply(data); return { ...order } },
  updateMany: async ({ where, data }: Row) => {
    if (!matches(where)) return { count: 0 }
    apply(data)
    return { count: 1 }
  },
}

// Settings, email templates and so on: nothing saved, so the app uses its defaults.
const emptyTable = {
  findUnique: async () => null,
  findFirst: async () => null,
  findMany: async () => [],
  create: async ({ data }: Row) => data,
  update: async ({ data }: Row) => data,
  updateMany: async () => ({ count: 0 }),
  upsert: async ({ create }: Row) => create,
}

// src/lib/prisma.ts reuses a client it finds here instead of making its own.
;(globalThis as any).prisma = new Proxy({}, {
  get: (_, table) => (table === 'then' ? undefined : table === 'order' ? orders : emptyTable),
})

reset()
