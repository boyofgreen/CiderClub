// Runs once when the server starts. The app has no cron, so the weekly supply
// list is checked here on a timer; the database records which weeks were handled.
// If the app was asleep at send time, the first check after it wakes sends it.
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    if (process.env.NODE_ENV !== 'production' || process.env.NEXT_PHASE === 'phase-production-build') return

    const { sendWeeklySupplyList } = await import('@/services/supplies')
    const check = () =>
      sendWeeklySupplyList().catch((err) => console.error('[supplies] Weekly list check failed:', err))
    void check()
    setInterval(check, 15 * 60 * 1000)

    // Catches payment links that were paid without a Square webhook reaching us.
    const { syncOpenPaymentLinks } = await import('@/services/square/paymentLinks')
    const checkLinks = () =>
      syncOpenPaymentLinks().catch((err) => console.error('[payment-link] Check failed:', err))
    void checkLinks()
    setInterval(checkLinks, 5 * 60 * 1000)
  }
}
