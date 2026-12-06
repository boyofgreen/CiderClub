// Entry point for the cider-house-emails skill's stand-alone renderer.
// Bundled by scripts/email-skill/build.mjs into a single file with no
// dependencies, so an agent anywhere can preview an email exactly as the
// platform renders it. Uses the real converter and letterhead from src/.
import { readFileSync, writeFileSync } from 'node:fs'
import { markdownToHtml } from '@/lib/markdown'
import { baseTemplate, interpolate } from '@/lib/emailTemplates'
import { SITE } from '@/lib/siteInfo'

// Same letterhead as newsletterLetterhead() in src/services/newsletter.ts
function houseLetterhead(content: string): string {
  return baseTemplate(content, {
    wordmark: SITE.name,
    tagline: 'Castroville &amp; Comfort, Texas',
    footerHtml: `
    <p>You're receiving this because you signed up for emails from ${SITE.name}.</p>
    <p>${SITE.name} · ${SITE.address}</p>
    <p><a href="#">Unsubscribe</a></p>`,
  })
}

const args = process.argv.slice(2)
const flag = (f: string) => args.includes(f)
const value = (f: string) => (args.indexOf(f) >= 0 ? args[args.indexOf(f) + 1] : undefined)
const file = args.find((a, i) => !a.startsWith('-') && !['-o', '--vars'].includes(args[i - 1] ?? ''))

if (!file) {
  console.error(`Usage: node render-email.mjs <file> [options]

  <file>          campaign body (Markdown + ::: blocks), or an automated email's HTML with --html
  --club          club-member letterhead (default: customer newsletter letterhead)
  --html          the file is HTML (an automated email template), not Markdown
  --vars '{...}'  JSON values for {{placeholders}} (default: sample member Jane Doe)
  -o out.html     where to write (default: next to the input)`)
  process.exit(1)
}

const source = readFileSync(file, 'utf8')
const vars = { firstName: 'Jane', lastName: 'Doe', email: 'jane@example.com', ...JSON.parse(value('--vars') ?? '{}') }
const body = interpolate(flag('--html') ? source : markdownToHtml(source), vars)
const html = flag('--club') || flag('--html') ? baseTemplate(body) : houseLetterhead(body)
const out = value('-o') ?? file.replace(/\.(md|markdown|html?|txt)$/i, '') + '.rendered.html'
writeFileSync(out, html)
console.log(`Wrote ${out}`)

// Warn about things that won't survive sending
const notHttps = [...source.matchAll(/!\[[^\]]*\]\(([^)\s]+)\)/g)].map((m) => m[1]).filter((u) => !u.startsWith('https://'))
if (notHttps.length) console.log(`Images that won't show (not https — upload them in the editor): ${notHttps.join(', ')}`)
const unclosed = (source.match(/^:::\s*[a-z]+\s*$/gim) ?? []).length - (source.match(/^:::\s*$/gm) ?? []).length
if (unclosed > 0) console.log(`${unclosed} ::: block(s) never closed — add a ::: line after each block.`)
const unknown = [...source.matchAll(/^:::\s*([a-z]+)\s*$/gim)].map((m) => m[1].toLowerCase()).filter((k) => !['columns', 'button', 'callout', 'center'].includes(k))
if (unknown.length) console.log(`Unknown blocks (shown as plain text): ${unknown.join(', ')}`)
