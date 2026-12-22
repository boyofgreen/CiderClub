import { prisma } from '@/lib/prisma'
import { formatDateShort } from '@/lib/utils'
import type { Metadata } from 'next'
import { SupplyRequests } from './SupplyRequests'

export const metadata: Metadata = { title: 'Tasting Room Supplies' }

export default async function SuppliesPage() {
  const requests = await prisma.supplyRequest.findMany({
    where: { status: 'OPEN' },
    orderBy: { createdAt: 'asc' },
  })

  return (
    <div className="space-y-6">
      <h1 style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontWeight: 400, fontSize: 'clamp(22px,3vw,30px)', color: 'var(--ink)' }}>
        Tasting Room Supplies
      </h1>
      <SupplyRequests
        requests={requests.map((r) => ({
          id: r.id,
          item: r.item,
          notes: r.notes,
          requestedBy: r.requestedBy,
          requestedOn: formatDateShort(r.createdAt),
        }))}
      />
    </div>
  )
}
