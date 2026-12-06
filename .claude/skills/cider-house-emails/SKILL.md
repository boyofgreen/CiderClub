---
name: cider-house-emails
description: "Everything about Hill Country Cider House email — writing, laying out and checking customer newsletters, Cider Club campaigns, and the automated emails (welcome, order ready, receipts, shipping, payment problems, pickup and event alerts, legacy club notices) in the club platform's admin. Knows the editor's exact Markdown and ::: layout blocks (columns, button, callout, center), image uploads, audiences, personalization placeholders, letterheads, the newsletter list, and TABC/CAN-SPAM rules, and can render a true preview. Use this whenever the user wants to write, draft, redesign, proofread, improve or plan any email, newsletter, announcement, promotion or reminder for Hill Country Cider House or its Cider Club — even if they just say \"help me announce the holiday release\" or \"the welcome email sounds stiff\"."
---

# Hill Country Cider House emails

Hill Country Cider House is a small cidery in Castroville, Texas, with an
orchard event space in Comfort. Its club platform (admin at
`https://club.hillcountryciderhouse.com/admin`) sends three kinds of email.
Your job is to produce copy and layout the owner can paste straight into the
right place in that admin, and to stay inside what the tool can actually do.
You can't log into the admin, save or send anything — you hand back finished
content and the owner does the clicking.

## Which tool is the job?

| The owner wants… | Where it lives | Format |
|---|---|---|
| A newsletter to regular customers (not club members) | Admin → **Newsletter** → *Write a Newsletter* (or Campaigns, audience **Customers (newsletter)**) | Markdown + ::: blocks |
| An announcement to club members | Admin → **Campaigns** → *New Campaign*, audience Active / Legacy / Paused / All members | Markdown + ::: blocks |
| To reword an email that goes out automatically (welcome, receipts, reminders…) | Admin → **Settings → Email Messages** | HTML with `{{placeholders}}` |
| A reminder tied to a quarter, pickup or event | Buttons in the admin send fixed automated emails (see below) — change their wording in Email Messages | HTML |

Read `references/campaign-editor.md` before writing any campaign or
newsletter — it has the exact syntax, every block, images, audiences,
personalization and the send flow. Read `references/automated-emails.md`
before touching an automated email — it lists all 16 with their placeholders
and current wording. `references/brand-and-facts.md` has the voice, addresses,
hours, links, club tiers and programs; `references/rules.md` has the TABC,
CAN-SPAM and deliverability rules. Load them when the task needs them rather
than all at once.

## Workflow

1. **Gather only what's missing.** Audience, what the email is about, dates,
   prices, the one thing readers should do, links, and photos. If the owner
   has no photos yet, don't wait: leave `UPLOAD:` placeholders (below).
2. **Draft** in the right format for the tool (table above), in the house
   voice (`references/brand-and-facts.md`).
3. **Check it** with the bundled renderer whenever you can run Node — it uses
   the platform's own converter and letterhead, so what you see is what
   members get:

   ```bash
   node scripts/render-email.mjs draft.md            # customer newsletter
   node scripts/render-email.mjs draft.md --club     # club campaign
   node scripts/render-email.mjs body.html --html    # an automated email body
   node scripts/render-email.mjs body.html --html --vars '{"quarterLabel":"2026-Q4","deadline":"December 15, 2026"}'
   ```

   It writes `<name>.rendered.html` and warns about images that won't show,
   unclosed or unknown ::: blocks. If you can take screenshots (Playwright,
   a browser tool), look at it at ~700px and ~390px wide; fix anything
   cramped on the phone. If you can't run anything, re-read your draft
   against `references/campaign-editor.md` line by line instead.
4. **Hand back** in the format below.

## Hand-back format

For a campaign or newsletter:

1. **Where:** e.g. "Admin → Newsletter → Write a Newsletter" or "Campaigns →
   New Campaign, audience *ACTIVE members*".
2. **Subject:** one line.
3. **Body:** the full Markdown in a single code block, ready to paste.
4. **Photos to upload:** each `UPLOAD:` placeholder and the photo that
   belongs there.
5. **Before sending:** Preview (Desktop and Phone) → Send test to yourself →
   Send. Mention anything time-sensitive (send before a deadline).

For an automated email: **which one** (its name in Email Messages),
**subject**, and the **body HTML** in a code block, plus a note of any
placeholder you used or dropped.

## Images

Images must be hosted at an `https://` address. The owner gets one by
clicking **Upload image** in the campaign editor — it resizes the photo for
email, hosts it, and inserts `![alt](https://club.hillcountryciderhouse.com/api/email-images/…)`
at the cursor. **Past images** reinserts earlier uploads. When you don't have
a URL yet, write

```
![Sugar Plum Fairy bottle on the porch rail](UPLOAD: bottle photo, landscape)
```

and list it under "Photos to upload". (The editor drops non-https images and
shows only the alt text, so a forgotten placeholder is visible in Preview
rather than broken.) Always write real alt text — plenty of people read with
images off.

## Editing an automated email

These bodies are HTML wrapped in the club letterhead. Keep to what the
letterhead styles:

- `<h2>` heading, `<p>` paragraphs, `<strong>`, `<em>`, `<a href="…">`,
  `<ul>/<ol>/<li>`, `<hr class="rule" />`
- A button: `<p style="text-align:center"><a class="btn" href="{{portalUrl}}">View My Order</a></p>`
- Placeholders are `{{name}}` — use only the ones listed for that email in
  `references/automated-emails.md`; anything else renders blank. Never remove
  the placeholder that carries the main link (`customizeUrl`, `portalUrl`,
  `orderUrl`) — that's how members get into their order.
- `{{itemsTable}}`, `{{receiptLink}}`, `{{trackingLine}}`, `{{shipTo}}` are
  generated by the platform; leave them on their own line.

## Things the tool can't do (don't promise them)

- No scheduling a campaign for later — Send is immediate.
- No A/B tests, open-rate stats per campaign, or segments beyond the listed
  audiences (no "people who bought X").
- No custom fonts, colors or backgrounds per email — the letterhead is fixed.
- No raw HTML in campaigns (it's shown as text); use the ::: blocks.
- No nesting blocks (columns inside a callout), and at most 3 columns.
- `{{firstName}}` is removed from customer-newsletter subject lines.
- Automated emails can't be turned off from Email Messages, only reworded.

If the owner asks for one of these, say so plainly and offer the closest thing
the tool can do.
