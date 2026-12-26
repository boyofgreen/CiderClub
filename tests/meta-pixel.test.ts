import test from 'node:test'
import assert from 'node:assert/strict'
import { classifyLink } from '@/lib/metaPixel'
import { withUtm } from '@/lib/outbound'
import { SITE } from '@/lib/siteInfo'

const ORIGIN = 'https://www.hillcountryciderhouse.com'
const eventFor = (href: string) => classifyLink(href, ORIGIN)?.event

test('links map to the right click event', () => {
  assert.equal(eventFor(SITE.phoneHref), 'CallClick')
  assert.equal(eventFor(`mailto:${SITE.email}`), 'EmailClick')
  assert.equal(eventFor(SITE.shop), 'ShopClick')
  assert.equal(eventFor(SITE.supperClub), 'TicketClick')
  assert.equal(eventFor('/register?plan=abc'), 'ClubJoinClick')
  assert.equal(eventFor('/club'), 'ClubJoinClick')
  assert.equal(eventFor('/about'), undefined)
  assert.equal(eventFor(SITE.instagram), undefined)
  assert.equal(eventFor('https://notsquare.site/'), undefined)
})

test('directions links name the location', () => {
  assert.equal(classifyLink(SITE.addressMapUrl, ORIGIN)?.params.location_name, 'Castroville Tasting Room')
  assert.equal(classifyLink(SITE.comfortMapUrl, ORIGIN)?.params.location_name, 'Holiday Orchard, Comfort')
})

test('phone numbers and email addresses stay out of parameters', () => {
  for (const href of [SITE.phoneHref, `mailto:${SITE.email}?subject=Hi`]) {
    assert.deepEqual(classifyLink(href, ORIGIN)?.params, {})
  }
})

test('UTM tags go on shop and ticket links only, without replacing existing ones', () => {
  assert.equal(
    withUtm(SITE.shop, 'footer'),
    'https://hillcountryciderhouse.square.site/?utm_source=website&utm_medium=referral&utm_campaign=shop&utm_content=footer',
  )
  assert.equal(new URL(withUtm(`${SITE.supperClub}?utm_source=email`, 'x')).searchParams.get('utm_source'), 'email')
  assert.equal(withUtm(SITE.instagram, 'footer'), SITE.instagram)
  assert.equal(withUtm('not a url', 'footer'), 'not a url')
})
