/**
 * Render a newsletter draft (the same Markdown + ::: blocks the admin editor
 * takes) into the full email HTML, letterhead and all, so it can be opened in
 * a browser or screenshotted.
 *
 *   npx tsx scripts/newsletter-preview.ts draft.md            # customer newsletter letterhead
 *   npx tsx scripts/newsletter-preview.ts draft.md --club     # club-member letterhead
 *   npx tsx scripts/newsletter-preview.ts draft.md -o out.html
 *
 * Needs no database or API keys.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { markdownToHtml } from '@/lib/markdown'
import { baseTemplate, interpolate } from '@/lib/emailTemplates'
import { newsletterLetterhead } from '@/services/newsletter'

const args = process.argv.slice(2)
const file = args.find((a) => !a.startsWith('-') && args[args.indexOf(a) - 1] !== '-o')
if (!file) {
  console.error('Usage: npx tsx scripts/newsletter-preview.ts <draft.md> [--club] [-o out.html]')
  process.exit(1)
}
const outIdx = args.indexOf('-o')
const out = outIdx >= 0 ? args[outIdx + 1] : file.replace(/\.md$/i, '') + '.html'

const body = interpolate(markdownToHtml(readFileSync(file, 'utf8')), {
  firstName: 'Jane',
  lastName: 'Doe',
  email: 'jane@example.com',
})
const html = args.includes('--club') ? baseTemplate(body) : newsletterLetterhead(body, '#')
writeFileSync(out, html)

// Flag images the email will drop: the editor only keeps https images
const dropped = [...readFileSync(file, 'utf8').matchAll(/!\[[^\]]*\]\(([^)\s]+)\)/g)]
  .map((m) => m[1])
  .filter((u) => !u.startsWith('https://'))
console.log(`Wrote ${out}`)
if (dropped.length) console.log(`Not https, so they won't show (upload them in the editor): ${dropped.join(', ')}`)
