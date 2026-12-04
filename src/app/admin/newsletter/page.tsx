import Link from 'next/link'
import { prisma } from '@/lib/prisma'
import { formatDateTime } from '@/lib/utils'
import { getSetting, SETTING_KEYS } from '@/lib/settings'
import { FREE_PLAN_CONTACTS } from '@/services/newsletter'
import { SyncButton, ContactToggle } from './NewsletterControls'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Newsletter' }
export const dynamic = 'force-dynamic'

const FILTERS = [
  { key: 'receiving', label: 'Receiving' },
  { key: 'unsubscribed', label: 'Unsubscribed' },
  { key: 'club', label: 'Club members' },
  { key: 'left', label: 'Left Square list' },
  { key: 'problems', label: 'Problems' },
  { key: 'all', label: 'All' },
] as const

const REASONS: Record<string, string> = {
  LINK: 'Unsubscribe link',
  COMPLAINT: 'Marked as spam',
  ADMIN: 'Removed by you',
}

export default async function NewsletterPage({
  searchParams,
}: {
  searchParams: { filter?: string; search?: string; page?: string }
}) {
  const filter = FILTERS.some((f) => f.key === searchParams.filter) ? searchParams.filter! : 'receiving'
  const search = searchParams.search?.trim() ?? ''
  const page = Math.max(1, parseInt(searchParams.page ?? '1') || 1)
  const pageSize = 50

  const memberEmails = (
    await prisma.member.findMany({ where: { status: { not: 'CANCELLED' } }, select: { email: true } })
  ).map((m) => m.email.toLowerCase())

  const where = {
    ...(filter === 'receiving' ? { inResend: true, unsubscribed: false } : {}),
    ...(filter === 'unsubscribed' ? { unsubscribed: true } : {}),
    ...(filter === 'club' ? { email: { in: memberEmails } } : {}),
    ...(filter === 'left' ? { squareSubscribed: false, unsubscribed: false } : {}),
    ...(filter === 'problems' ? { syncError: { not: null } } : {}),
    ...(search
      ? {
          OR: [
            { email: { contains: search, mode: 'insensitive' as const } },
            { firstName: { contains: search, mode: 'insensitive' as const } },
            { lastName: { contains: search, mode: 'insensitive' as const } },
          ],
        }
      : {}),
  }

  const [contacts, total, receiving, unsubscribed, everSynced, lastSync, campaigns, problems] = await Promise.all([
    prisma.marketingContact.findMany({
      where,
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }, { email: 'asc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.marketingContact.count({ where }),
    prisma.marketingContact.count({ where: { inResend: true, unsubscribed: false } }),
    prisma.marketingContact.count({ where: { unsubscribed: true } }),
    prisma.marketingContact.count(),
    getSetting(SETTING_KEYS.NEWSLETTER_LAST_SYNC),
    prisma.campaign.findMany({
      where: { recipientFilter: { contains: 'CUSTOMERS' } },
      orderBy: { createdAt: 'desc' },
      take: 5,
    }),
    prisma.marketingContact.count({ where: { syncError: { not: null } } }),
  ])
  const clubSet = new Set(memberEmails)
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const qs = (p: Record<string, string | number | undefined>) =>
    '?' +
    new URLSearchParams(
      Object.entries({ filter, search: search || undefined, ...p }).filter(([, v]) => v !== undefined) as [string, string][]
    ).toString()

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontWeight: 400, fontSize: 'clamp(22px,3vw,30px)', color: 'var(--ink)' }}>
            Newsletter
          </h1>
          <p className="mt-1 max-w-xl text-sm text-stone-500">
            Regular customers who opted into email in Square (its &ldquo;Email Subscribers&rdquo; list), minus
            club members and anyone who unsubscribed. {lastSync ? `Last synced ${formatDateTime(lastSync)}.` : 'Not synced yet.'}{' '}
            Sending a newsletter syncs first, so the list is always current.
          </p>
        </div>
        <SyncButton />
      </div>

      {problems > 0 && (
        <div className="border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <strong>{problems} contact{problems === 1 ? '' : 's'} couldn&apos;t be added</strong>, usually because the
          email in Square has a typo. Fix the address in Square, then sync again.{' '}
          <Link href="/admin/newsletter?filter=problems" className="underline font-medium">See which</Link>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <Stat
          label="Will receive the newsletter"
          value={receiving}
          sub={
            receiving > FREE_PLAN_CONTACTS
              ? `Over Resend's free ${FREE_PLAN_CONTACTS}-contact limit`
              : `${FREE_PLAN_CONTACTS - receiving} left on Resend's free plan`
          }
          warn={receiving > FREE_PLAN_CONTACTS}
        />
        <Stat label="Unsubscribed" value={unsubscribed} sub="Never emailed again unless you resubscribe them" />
        <Stat label="Contacts synced from Square" value={everSynced} sub="Including club members and opt-outs" />
      </div>

      <div className="border bg-cream-paper p-5 shadow-sm" style={{ borderColor: 'var(--rule)' }}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold text-stone-900">Newsletters</h2>
          <Link href="/admin/campaigns/new?audience=CUSTOMERS" className="btn-saloon" style={{ fontSize: 10, padding: '10px 18px' }}>
            Write a Newsletter
          </Link>
        </div>
        {campaigns.length === 0 ? (
          <p className="mt-2 text-sm text-stone-400">None yet. Newsletters are campaigns sent to &ldquo;Customers&rdquo;.</p>
        ) : (
          <ul className="mt-3 divide-y divide-stone-100 text-sm">
            {campaigns.map((c) => (
              <li key={c.id} className="flex items-center justify-between py-2">
                <Link href={`/admin/campaigns/${c.id}`} className="font-medium text-stone-800 hover:text-terracotta">{c.subject}</Link>
                <span className="text-xs text-stone-500">
                  {c.sentAt ? `Sent ${formatDateTime(c.sentAt)} · ${c.sentCount} recipients` : c.status === 'SENDING' ? 'Sending…' : 'Draft'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f.key}
            href={`/admin/newsletter${qs({ filter: f.key, page: undefined })}`}
            className={`px-3 py-1.5 text-xs font-medium border transition ${
              filter === f.key ? 'bg-stone-900 text-white border-stone-900' : 'border-stone-300 text-stone-600 hover:bg-stone-50'
            }`}
          >
            {f.label}
          </Link>
        ))}
        <form method="GET" action="/admin/newsletter" className="ml-auto flex gap-2">
          <input type="hidden" name="filter" value={filter} />
          <input name="search" defaultValue={search} placeholder="Search name or email…" className="input max-w-xs" />
          <button type="submit" className="btn-secondary">Search</button>
        </form>
      </div>

      <div className="border bg-cream-paper shadow-sm overflow-x-auto" style={{ borderColor: 'var(--rule)' }}>
        {contacts.length === 0 ? (
          <p className="py-12 text-center text-sm text-stone-400">
            {everSynced === 0 ? 'No contacts yet. Click “Sync from Square” to pull in your email subscribers.' : 'No contacts match.'}
          </p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-stone-100 text-left text-xs uppercase tracking-wide text-stone-500">
                <th className="px-6 py-3 font-semibold">Name</th>
                <th className="px-4 py-3 font-semibold">Email</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {contacts.map((c) => {
                const isMember = clubSet.has(c.email)
                const status = c.syncError
                  ? `Couldn't add: ${c.syncError}`
                  : c.unsubscribed
                  ? `Unsubscribed${c.unsubscribeReason ? ` · ${REASONS[c.unsubscribeReason] ?? c.unsubscribeReason}` : ''}`
                  : isMember
                    ? 'Club member (gets club email instead)'
                    : !c.squareSubscribed
                      ? 'No longer subscribed in Square'
                      : c.inResend
                        ? 'Receiving'
                        : 'Added on next sync'
                return (
                  <tr key={c.id}>
                    <td className="px-6 py-3 text-stone-800">{[c.firstName, c.lastName].filter(Boolean).join(' ') || '—'}</td>
                    <td className="px-4 py-3 text-stone-600">{c.email}</td>
                    <td className={`px-4 py-3 ${c.syncError ? 'text-amber-700' : c.unsubscribed ? 'text-red-700' : c.inResend ? 'text-green-700' : 'text-stone-500'}`}>{status}</td>
                    <td className="px-4 py-3 text-right">
                      <ContactToggle id={c.id} unsubscribed={c.unsubscribed} email={c.email} />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-sm text-stone-500">
          <span>
            Page {page} of {totalPages} · {total} contacts
          </span>
          <div className="flex gap-2">
            {page > 1 && <Link href={`/admin/newsletter${qs({ page: page - 1 })}`} className="btn-secondary">Previous</Link>}
            {page < totalPages && <Link href={`/admin/newsletter${qs({ page: page + 1 })}`} className="btn-secondary">Next</Link>}
          </div>
        </div>
      )}
    </div>
  )
}

function Stat({ label, value, sub, warn }: { label: string; value: number; sub: string; warn?: boolean }) {
  return (
    <div className="border bg-cream-paper p-5 shadow-sm" style={{ borderColor: 'var(--rule)' }}>
      <p className="text-xs text-stone-500">{label}</p>
      <p className="mt-1 text-2xl font-bold text-stone-900">{value}</p>
      <p className={`mt-1 text-xs ${warn ? 'text-red-700 font-medium' : 'text-stone-400'}`}>{sub}</p>
    </div>
  )
}
