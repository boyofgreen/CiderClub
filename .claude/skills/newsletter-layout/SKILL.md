---
name: newsletter-layout
description: Lay out a Hill Country Cider House email — a customer newsletter or a club campaign — using the admin editor's Markdown and ::: layout blocks (columns, button, callout, center), check it in the real letterhead at desktop and phone widths, and hand back a subject line and body ready to paste into Admin → Campaigns. Use when asked to write, design, lay out or improve a newsletter or campaign email.
---

# Newsletter layout

You produce two things: a **subject line** and a **body** in the editor's
Markdown dialect. The owner pastes them into Admin → Campaigns (or the
Newsletter page's "Write a Newsletter"), previews, test-sends and sends. You
can't send or save campaigns yourself.

## 1. Gather

Ask only for what's missing:

- **Audience.** *Customers (newsletter)* — regular customers, the Cider House
  letterhead — or *club members* (Active / Legacy / Paused), the club letterhead.
- **What it's about**, dates, prices, and the **one thing readers should do**
  (buy tickets, come to the release, reply).
- **Links**: tickets (TicketsCandy), the shop, the club page
  `https://club.hillcountryciderhouse.com/club`, events
  `https://www.hillcountryciderhouse.com/events`.
- **Images.** Images must be hosted. The owner uploads them in the editor with
  **Upload image** (it hosts them and inserts the link). If you don't have the
  URLs yet, write a placeholder: `![Sugar Plum Fairy bottle](UPLOAD: bottle photo)`
  and list them at the end so the owner can swap each one in.

## 2. Write

Voice: warm, neighborly Texas Hill Country — short sentences, specific
details (flavors, the orchard, the porch), no hype or exclamation-point
pileups. Sign off as "Cheers, The Hill Country Cider House team" (or JB if
the owner asks).

Keep it short: one screen on a phone for the intro, one main call to action,
2–4 sections at most. Subject line under ~50 characters, specific
("Sugar Plum Fairy is back for the holidays"), no ALL CAPS or "FREE".

### Syntax the editor understands (nothing else)

Markdown: `## Heading`, `### Subheading`, `**bold**`, `*italic*`,
`- bullets`, `1. numbered`, `> quote`, `---` divider, `[link](https://…)`,
`![alt text](https://…image)`. Raw HTML is escaped, so don't use it.

Layout blocks, each opened by a `:::name` line and closed by a `:::` line:

```
:::columns
![Sugar Plum Fairy](https://…)
|||
### Sugar Plum Fairy
Ripe red plums and a little cinnamon. 2.9% ABV.
:::
```
Two or three columns separated by `|||` lines (max three). They sit side by
side on desktop and stack on phones. Any Markdown works inside a column.

```
:::button
[Get Tickets](https://ticketscandy.com/e/…)
:::
```
A centered button. Use it for the main action; one per email, two at most.

```
:::callout
**Club members:** your holiday order is ready to customize.
:::
```
A shaded box for a highlight, deadline or member note.

```
:::center
Text you want centered, like a closing line.
:::
```

Blocks don't nest (no columns inside a callout).

Personalization: `{{firstName}}` works in the body (customer newsletters fall
back to "there"). For customer newsletters it is removed from the subject, so
don't build the subject around it.

## 3. Recipes

- **Release / product feature:** short intro → `:::columns` rows alternating
  image-left/text-right and text-left/image-right → `:::button` to buy or visit.
- **Event:** heading with the date → one-paragraph pitch → `:::callout` with
  when/where/price → `:::button` Get Tickets.
- **Lineup of 3:** `:::columns` with three columns, each an image, `### name`
  and one line.
- **Club reminder:** `:::callout` with the deadline → one sentence →
  `:::button` to the member portal.

## 4. Rules you must follow

- **TABC:** no inducements tied to buying alcohol (no "free bottle with
  purchase", no "buy one get one"), nothing aimed at under-21s, no health
  claims. Event tickets, members-only pricing that already exists, and
  tasting-room hours are fine.
- Every image needs real alt text — many readers have images off.
- Don't make an image-only email or put key info (date, price) only inside an
  image.
- Customer newsletters get the address and unsubscribe link automatically;
  don't add your own.

## 5. Check it

Save the body to a file in your scratch space and render it with the real
letterhead:

```bash
npx tsx scripts/newsletter-preview.ts /path/to/draft.md            # customer newsletter
npx tsx scripts/newsletter-preview.ts /path/to/draft.md --club     # club campaign
```

It writes `draft.html` next to the file and warns about images that aren't
https yet. If Playwright and Chromium are available, screenshot it at desktop
(700px) and phone (390px) widths and look at both:

```js
const { chromium } = require('playwright')
const b = await chromium.launch(process.env.PLAYWRIGHT_BROWSERS_PATH ? { executablePath: '/opt/pw-browsers/chromium' } : {})
for (const [w, name] of [[700, 'desktop'], [390, 'phone']]) {
  const p = await b.newPage({ viewport: { width: w, height: 900 } })
  await p.goto('file:///path/to/draft.html')
  await p.screenshot({ path: `/path/to/${name}.png`, fullPage: true })
}
await b.close()
```

Fix anything cramped on the phone (three columns of long text usually is) or
too long, then re-render.

## 6. Hand back

Give the owner, in this order:

1. **Subject:** the line.
2. **Audience:** which to pick in the editor.
3. **Body:** the full Markdown in one code block, ready to paste.
4. **Images to upload:** each `UPLOAD:` placeholder and what photo belongs
   there. In the editor, delete the placeholder line, put the cursor there and
   click **Upload image**.
5. A reminder to use **Preview** (Desktop and Phone) and **Send test** before
   sending.
