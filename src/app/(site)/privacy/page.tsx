import type { Metadata } from 'next'
import { SITE } from '@/lib/siteInfo'

export const metadata: Metadata = {
  title: 'Privacy',
  description:
    'What information Hill Country Cider House collects on this website, how it is used, and how advertising cookies and the Meta Pixel work here.',
  alternates: { canonical: '/privacy' },
}

const LINK: React.CSSProperties = { textDecoration: 'underline' }

const SECTIONS: Array<{ title: string; body: React.ReactNode[] }> = [
  {
    title: 'What you give us',
    body: [
      <>
        When you send us a message, we receive the name, email address, phone number and message you
        enter. We use them to answer you.
      </>,
      <>
        When you join the Cider Club, we keep your contact details, the plan you picked and your order
        history so we can run your membership. If you start signing up and don&rsquo;t finish, we may
        keep the contact details you entered and follow up with you. If you sign in with Google or
        Facebook, they share your name, email address and profile picture with us.
      </>,
      <>
        Card details go straight to Square, our payment processor. We never see or store your full
        card number.
      </>,
    ],
  },
  {
    title: 'Cookies and advertising',
    body: [
      <>
        We use cookies to keep members signed in, and we count visits to our public pages.
      </>,
      <>
        We also use the Meta Pixel, a tool from the company behind Facebook and Instagram. It sets
        advertising cookies and tells Meta which of our public pages you visit and when you do things
        like tap for directions, call us, open our shop or a ticket page, send the contact form or
        join the club. Meta also receives technical details such as your IP address and browser type,
        and may connect this activity to your Facebook or Instagram account. We use it to measure our
        ads and show them to people likely to enjoy what we make.
      </>,
      <>
        We don&rsquo;t send Meta the name, email address, phone number, message or payment details you
        enter on this site, and the pixel doesn&rsquo;t report visits to member account pages.
      </>,
    ],
  },
  {
    title: 'Your choices',
    body: [
      <>
        You can manage how Meta uses activity from other websites in your{' '}
        <a
          href="https://www.facebook.com/adpreferences"
          target="_blank"
          rel="noopener noreferrer"
          style={LINK}
        >
          Facebook ad preferences
        </a>
        . You can also block or delete cookies in your browser, or use an ad blocker. The site still
        works without the pixel.
      </>,
    ],
  },
  {
    title: 'Who else is involved',
    body: [
      <>
        Other companies help us run the site and the club, including Square for payments and our online
        shop, TicketsCandy for event tickets, and Resend for email. Our shop and ticket pages are on
        their own websites, which have their own privacy policies. The Meta Pixel also runs on our
        Square shop.
      </>,
    ],
  },
]

export default function PrivacyPage() {
  return (
    <section className="hc-bone hc-section--top" style={{ paddingBottom: 120 }}>
      <div className="hc-wrap">
        <p className="hc-eyebrow" style={{ marginBottom: 28 }}>
          Updated December 26, 2026
        </p>
        <h1 className="hc-display" style={{ fontSize: 'clamp(38px,5.4vw,84px)', lineHeight: 0.98, marginBottom: 56 }}>
          Privacy
        </h1>
        <div style={{ display: 'grid', gap: 48, maxWidth: '68ch' }}>
          {SECTIONS.map(({ title, body }) => (
            <div key={title}>
              <h2 className="hc-display" style={{ fontSize: 30, margin: '0 0 18px' }}>
                {title}
              </h2>
              {body.map((paragraph, i) => (
                <p key={i} className="hc-lede" style={{ marginBottom: 18 }}>
                  {paragraph}
                </p>
              ))}
            </div>
          ))}
          <div>
            <h2 className="hc-display" style={{ fontSize: 30, margin: '0 0 18px' }}>
              Questions
            </h2>
            <p className="hc-lede">
              To ask about your information, or to have us correct or delete it, email{' '}
              <a href={`mailto:${SITE.email}`} style={LINK}>
                {SITE.email}
              </a>{' '}
              or call{' '}
              <a href={SITE.phoneHref} style={{ ...LINK, whiteSpace: 'nowrap' }}>
                {SITE.phone}
              </a>
              .
            </p>
          </div>
        </div>
      </div>
    </section>
  )
}
