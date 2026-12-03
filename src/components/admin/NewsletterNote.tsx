import Link from 'next/link'

/** What's different about sending to the customer list. */
export function NewsletterNote() {
  return (
    <div className="mt-2 border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 space-y-1">
      <p>
        <strong>Customer newsletter.</strong> Goes to the regular customers on the{' '}
        <Link href="/admin/newsletter" className="underline">Newsletter list</Link> (Square email subscribers, minus
        club members and unsubscribes), wrapped in the Cider House letterhead with your address and an unsubscribe link.
      </p>
      <p>
        <code>{'{{firstName}}'}</code> works in the body (falls back to &ldquo;there&rdquo;); it&apos;s left out of the
        subject line. Avoid offering anything in exchange for buying alcohol &mdash; TABC rules on inducements apply.
      </p>
    </div>
  )
}
