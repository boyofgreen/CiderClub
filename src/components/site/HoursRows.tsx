import { getSiteHours } from '@/services/siteHours'
import { activeNotice, specialRows, todayInTexas, weeklyRows, type HoursRow } from '@/lib/hours'

const HEADING: React.CSSProperties = { fontWeight: 500, fontSize: 22, margin: '0 0 18px' }

function Rows({ rows, closedColor }: { rows: HoursRow[]; closedColor: string }) {
  return (
    <div className="hc-rows">
      {rows.map((row) => (
        <div key={row.label} className="hc-hours-row" style={{ color: row.closed ? closedColor : undefined }}>
          <span>{row.label}</span>
          <span style={{ whiteSpace: 'nowrap' }}>{row.hours}</span>
        </div>
      ))}
    </div>
  )
}

/** The weekly hours, with any notice and special dates coming up above them. */
export async function HoursRows({ closedColor = 'rgba(245,238,227,0.5)' }: { closedColor?: string }) {
  const hours = await getSiteHours()
  const today = todayInTexas()
  const notice = activeNotice(hours, today)
  const special = specialRows(hours, today)
  const weekly = <Rows rows={weeklyRows(hours)} closedColor={closedColor} />
  if (!notice && !special.length) return weekly

  return (
    <>
      <div style={{ marginBottom: 48 }}>
        <h3 className="hc-display" style={HEADING}>
          {notice?.title ?? 'Special hours'}
        </h3>
        {special.length > 0 && <Rows rows={special} closedColor={closedColor} />}
        {notice && <p style={{ fontSize: 17, lineHeight: 1.6, margin: '18px 0 0' }}>{notice.body}</p>}
      </div>
      <h3 className="hc-display" style={HEADING}>
        Regular hours
      </h3>
      {weekly}
    </>
  )
}
