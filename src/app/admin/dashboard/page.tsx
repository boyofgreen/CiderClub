import Link from 'next/link'
import { prisma } from '@/lib/prisma'
import { formatCents, formatDate, formatDateShort } from '@/lib/utils'
import { KpiCard } from '@/components/ui/Card'
import { StatusBadge } from '@/components/ui/Badge'
import {
  Users, DollarSign, ShoppingBag, Calendar, List,
  ChevronRight, Zap, AlertTriangle
} from 'lucide-react'
import type { Metadata } from 'next'
import { SupplyRequests } from './SupplyRequests'

export const metadata: Metadata = { title: 'Admin Dashboard' }

export default async function AdminDashboardPage() {
  const [
    activeMembers,
    pausedMembers,
    cancelledMembers,
    waitlistCount,
    legacyMembers,
    plans,
    currentQuarterOrders,
    recentOrders,
    upcomingPickup,
    failedOrders,
    emailIssues,
    supplyRequests,
  ] = await Promise.all([
    prisma.member.count({ where: { status: 'ACTIVE' } }),
    prisma.member.count({ where: { status: 'PAUSED' } }),
    prisma.member.count({ where: { status: 'CANCELLED' } }),
    prisma.member.count({ where: { status: 'WAITLIST' } }),
    prisma.member.count({ where: { status: 'LEGACY' } }),
    prisma.plan.findMany({ where: { isActive: true }, include: { _count: { select: { members: true } } } }),
    prisma.order.count({ where: { status: { notIn: ['BILLED', 'CANCELLED'] } } }),
    prisma.order.findMany({
      take: 5,
      orderBy: { createdAt: 'desc' },
      include: { member: true, quarter: true },
    }),
    prisma.pickupEvent.findFirst({
      where: { startsAt: { gte: new Date() } },
      orderBy: { startsAt: 'asc' },
      include: { quarter: true },
    }),
    prisma.order.count({ where: { status: 'PAYMENT_FAILED' } }),
    prisma.emailLog.count({ where: { status: { in: ['BOUNCED', 'COMPLAINED', 'FAILED'] } } }),
    prisma.supplyRequest.findMany({ where: { status: 'OPEN' }, orderBy: { createdAt: 'asc' } }),
  ])

  // Revenue comes from what members actually ordered, not a per-plan price:
  // a box costs whatever its bottles add up to.
  const now = new Date()
  const calendarQuarterStart = new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3, 1)
  const [billedThisQuarter, openOrderValue] = await Promise.all([
    prisma.order.aggregate({
      where: { status: 'BILLED', billedAt: { gte: calendarQuarterStart } },
      _sum: { totalInCents: true },
    }),
    prisma.order.aggregate({
      where: { status: { notIn: ['BILLED', 'CANCELLED'] } },
      _sum: { totalInCents: true },
    }),
  ])

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <h1 style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontWeight: 400, fontSize: 'clamp(22px,3vw,30px)', color: 'var(--ink)' }}>
          Dashboard
        </h1>
        <div className="flex items-center gap-2">
          <Link href="/admin/quarters/new" className="btn-primary text-sm">
            <Calendar className="h-4 w-4" /> New Quarter
          </Link>
        </div>
      </div>

      {/* Alerts */}
      {failedOrders > 0 && (
        <div className="flex items-center gap-3 bg-red-50 border border-red-200 px-4 py-3">
          <AlertTriangle className="h-5 w-5 text-red-500 shrink-0" />
          <p className="text-sm text-red-700">
            <strong>{failedOrders} orders</strong> have payment failures.{' '}
            <Link href="/admin/orders?status=PAYMENT_FAILED" className="underline font-medium">
              Review now →
            </Link>
          </p>
        </div>
      )}
      {emailIssues > 0 && (
        <div className="flex items-center gap-3 bg-orange-50 border border-orange-200 px-4 py-3">
          <AlertTriangle className="h-5 w-5 text-orange-500 shrink-0" />
          <p className="text-sm text-orange-700">
            <strong>{emailIssues} emails</strong> bounced, were marked as spam, or failed to send.{' '}
            <Link href="/admin/email-logs" className="underline font-medium">
              View email logs →
            </Link>
          </p>
        </div>
      )}

      {/* KPI cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard label="Active Members" value={activeMembers} sub={`${legacyMembers} legacy · ${pausedMembers} paused · ${cancelledMembers} cancelled`} icon={Users} color="amber" />
        <KpiCard label="Billed This Quarter" value={formatCents(billedThisQuarter._sum.totalInCents ?? 0)} sub={`${formatCents(openOrderValue._sum.totalInCents ?? 0)} in open orders`} icon={DollarSign} color="green" />
        <KpiCard label="Open Orders" value={currentQuarterOrders} sub="awaiting billing or pickup" icon={ShoppingBag} color="blue" />
        <KpiCard label="Waitlist" value={waitlistCount} sub="across all plans" icon={List} color="purple" />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Plans breakdown */}
        <div className="border p-6 shadow-sm bg-cream-paper" style={{ borderColor: 'var(--rule)' }}>
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold text-stone-900">Plan Breakdown</h2>
            <Link href="/admin/plans" className="text-xs text-terracotta hover:text-terracotta-deep">
              Manage plans →
            </Link>
          </div>
          <div className="space-y-3">
            {plans.map((plan) => (
              <div key={plan.id} className="flex items-center justify-between">
                <div className="flex-1">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-sm font-medium text-stone-700">{plan.name}</span>
                    <span className="text-sm font-semibold text-stone-900">{plan._count.members} members</span>
                  </div>
                  <div className="h-2 bg-stone-100">
                    <div
                      className="h-2 bg-terracotta transition-all"
                      style={{ width: activeMembers > 0 ? `${(plan._count.members / activeMembers) * 100}%` : '0%' }}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Next pickup */}
        <div className="border p-6 shadow-sm bg-cream-paper" style={{ borderColor: 'var(--rule)' }}>
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold text-stone-900">Next Pickup</h2>
            <Link href="/admin/pickups" className="text-xs text-terracotta hover:text-terracotta-deep">
              View all →
            </Link>
          </div>
          {upcomingPickup ? (
            <div>
              <div className="flex items-center gap-3 mb-3">
                <div className="flex h-10 w-10 items-center justify-center shrink-0" style={{ backgroundColor: 'var(--cream-deep)' }}>
                  <Calendar className="h-5 w-5 text-terracotta" />
                </div>
                <div>
                  <p className="font-semibold text-stone-800">{upcomingPickup.title}</p>
                  <p className="text-sm text-stone-500">{formatDate(upcomingPickup.startsAt)}</p>
                  {upcomingPickup.location && <p className="text-xs text-stone-400">{upcomingPickup.location}</p>}
                </div>
              </div>
              <Link href={`/admin/pickups/${upcomingPickup.id}`} className="flex items-center gap-1 text-xs text-terracotta hover:text-terracotta-deep">
                Manage event <ChevronRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          ) : (
            <div className="py-6 text-center text-stone-400 text-sm">
              No upcoming pickups.{' '}
              <Link href="/admin/pickups" className="text-terracotta underline">Schedule one</Link>
            </div>
          )}
        </div>
      </div>

      {/* Tasting room supply requests */}
      <SupplyRequests
        requests={supplyRequests.map((r) => ({
          id: r.id,
          item: r.item,
          notes: r.notes,
          requestedBy: r.requestedBy,
          requestedOn: formatDateShort(r.createdAt),
        }))}
      />

      {/* Recent orders */}
      <div className="border shadow-sm bg-cream-paper overflow-hidden" style={{ borderColor: 'var(--rule)' }}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-stone-100">
          <h2 className="font-semibold text-stone-900">Recent Orders</h2>
          <Link href="/admin/orders" className="text-xs text-terracotta hover:text-terracotta-deep">View all →</Link>
        </div>
        <div className="divide-y divide-stone-100">
          {recentOrders.map((order) => (
            <Link
              key={order.id}
              href={`/admin/orders/${order.id}`}
              className="flex items-center justify-between px-6 py-3 transition hover:bg-cream-deep"
            >
              <div>
                <span className="font-medium text-stone-800">{order.member.firstName} {order.member.lastName}</span>
                <span className="ml-2 text-sm text-stone-500">{order.quarter?.label ?? 'Ad Hoc'}</span>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm text-stone-600">{formatCents(order.totalInCents)}</span>
                <StatusBadge status={order.status} />
                <ChevronRight className="h-4 w-4 text-stone-400" />
              </div>
            </Link>
          ))}
        </div>
      </div>

      {/* Quick actions */}
      <div>
        <h2 className="font-semibold text-stone-900 mb-3">Quick Actions</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            { href: '/admin/quarters/new', icon: Calendar, label: 'Create New Quarter', sub: 'Set up next quarter' },
            { href: '/admin/members', icon: Users, label: 'Manage Members', sub: `${activeMembers} active` },
            { href: '/admin/campaigns/new', icon: Zap, label: 'Send Email Campaign', sub: 'Reach all members' },
          ].map((action) => (
            <Link
              key={action.href}
              href={action.href}
              className="flex items-center gap-4 border bg-cream-paper p-4 hover:shadow-sm transition"
              style={{ borderColor: 'var(--rule)' }}
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center" style={{ backgroundColor: 'var(--cream-deep)' }}>
                <action.icon className="h-5 w-5 text-terracotta" />
              </div>
              <div>
                <p className="font-medium text-stone-800">{action.label}</p>
                <p className="text-xs text-stone-400">{action.sub}</p>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </div>
  )
}
