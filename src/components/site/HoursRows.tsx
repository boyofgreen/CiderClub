import { getSiteHours } from '@/services/siteHours'
import { specialRows, todayInTexas, weeklyRows } from '@/lib/hours'

/** The weekly hours, followed by any upcoming special dates. */
export async function HoursRows({ closedColor = 'rgba(245,238,227,0.5)' }: { closedColor?: string }) {
  const hours = await getSiteHours()
  return (
    <div className="hc-rows">
      {[...weeklyRows(hours), ...specialRows(hours, todayInTexas())].map((row) => (
        <div key={row.label} className="hc-hours-row" style={{ color: row.closed ? closedColor : undefined }}>
          <span>{row.label}</span>
          <span style={{ whiteSpace: 'nowrap' }}>{row.hours}</span>
        </div>
      ))}
    </div>
  )
}
