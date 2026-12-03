/**
 * Resend's marketing API: contacts, segments and broadcasts.
 *
 * Called over REST rather than through the `resend` package because the
 * installed version still uses Audiences, which Resend has replaced with
 * Segments. Broadcasts are billed by contact count on Resend's marketing plan
 * and don't count against the transactional (club email) sending limits.
 */

const BASE = 'https://api.resend.com'
// Resend allows 10 requests/second per team; stay comfortably under it.
const MIN_INTERVAL_MS = 130

export class ResendApiError extends Error {
  constructor(message: string, public status: number, public body: unknown) {
    super(message)
  }
}

let lastRequestAt = 0
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function request<T>(method: string, path: string, body?: unknown, attempt = 1): Promise<T> {
  const key = process.env.RESEND_API_KEY
  if (!key) throw new ResendApiError('RESEND_API_KEY is not set', 0, null)

  const wait = lastRequestAt + MIN_INTERVAL_MS - Date.now()
  if (wait > 0) await sleep(wait)
  lastRequestAt = Date.now()

  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      // Resend rejects requests without a User-Agent
      'User-Agent': 'hill-country-cider-club',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })

  if (res.status === 429 && attempt < 5) {
    const retryAfter = Number(res.headers.get('retry-after')) || attempt
    await sleep(retryAfter * 1000)
    return request<T>(method, path, body, attempt + 1)
  }

  const text = await res.text()
  const json = text ? JSON.parse(text) : {}
  if (!res.ok) {
    const message = (json as { message?: string }).message ?? `Resend ${method} ${path} failed (${res.status})`
    throw new ResendApiError(message, res.status, json)
  }
  return json as T
}

// ── Segments ──

export async function createSegment(name: string): Promise<{ id: string }> {
  return request('POST', '/segments', { name })
}

// ── Contacts ──

export interface ResendContact {
  id: string
  email: string
  first_name?: string | null
  last_name?: string | null
  unsubscribed: boolean
}

/** Every contact in a segment, following the pagination cursor. */
export async function listSegmentContacts(segmentId: string): Promise<ResendContact[]> {
  const all: ResendContact[] = []
  let after: string | undefined
  for (;;) {
    const qs = new URLSearchParams({ limit: '100', segment_id: segmentId, ...(after ? { after } : {}) })
    const page = await request<{ data: ResendContact[]; has_more: boolean }>('GET', `/contacts?${qs}`)
    all.push(...page.data)
    if (!page.has_more || page.data.length === 0) return all
    after = page.data[page.data.length - 1].id
  }
}

export async function getContact(email: string): Promise<ResendContact | null> {
  try {
    return await request<ResendContact>('GET', `/contacts/${encodeURIComponent(email)}`)
  } catch (err) {
    if (err instanceof ResendApiError && err.status === 404) return null
    throw err
  }
}

/** Create a contact already placed in the segment. */
export async function createContact(c: {
  email: string
  firstName?: string | null
  lastName?: string | null
  segmentId: string
}): Promise<{ id: string }> {
  return request('POST', '/contacts', {
    email: c.email,
    ...(c.firstName ? { first_name: c.firstName } : {}),
    ...(c.lastName ? { last_name: c.lastName } : {}),
    unsubscribed: false,
    segments: [{ id: c.segmentId }],
  })
}

export async function updateContact(
  email: string,
  patch: { firstName?: string | null; lastName?: string | null; unsubscribed?: boolean }
): Promise<void> {
  await request('PATCH', `/contacts/${encodeURIComponent(email)}`, {
    ...(patch.firstName !== undefined ? { first_name: patch.firstName } : {}),
    ...(patch.lastName !== undefined ? { last_name: patch.lastName } : {}),
    ...(patch.unsubscribed !== undefined ? { unsubscribed: patch.unsubscribed } : {}),
  })
}

export async function addContactToSegment(email: string, segmentId: string): Promise<void> {
  await request('POST', `/contacts/${encodeURIComponent(email)}/segments/${segmentId}`)
}

export async function removeContactFromSegment(email: string, segmentId: string): Promise<void> {
  try {
    await request('DELETE', `/contacts/${encodeURIComponent(email)}/segments/${segmentId}`)
  } catch (err) {
    if (err instanceof ResendApiError && err.status === 404) return // already gone
    throw err
  }
}

// ── Broadcasts ──

/** Create a broadcast to a segment and send it right away. */
export async function sendBroadcast(b: {
  segmentId: string
  from: string
  replyTo?: string
  subject: string
  html: string
  name: string
}): Promise<{ id: string }> {
  return request('POST', '/broadcasts', {
    segment_id: b.segmentId,
    from: b.from,
    ...(b.replyTo ? { reply_to: b.replyTo } : {}),
    subject: b.subject,
    html: b.html,
    name: b.name,
    send: true,
  })
}
