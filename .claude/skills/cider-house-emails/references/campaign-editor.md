# Campaign & newsletter editor

## Contents
- Audiences and what each one gets
- The editor screen
- Markdown that works
- Layout blocks
- Personalization
- Images
- Preview, test, send
- The customer newsletter list
- Layout recipes

## Audiences and what each one gets

Pick one under **Recipients** in the campaign editor.

| Audience | Who | Letterhead & footer |
|---|---|---|
| **ACTIVE members** | Current Cider Club members | Club letterhead ("Hill Country Cider Club", "Your quarterly craft cider club"); footer says they're receiving it as a member |
| **LEGACY members** | Former members in the legacy club (opt-in quarterly orders at a discount, no other perks) | Club letterhead |
| **PAUSED members** | Members on a pause | Club letterhead |
| **All members** | Every member record, including cancelled and waitlist | Club letterhead |
| **Customers (newsletter)** | Regular customers who opted into email in Square, minus club members and anyone who unsubscribed (~200 people) | House letterhead ("Hill Country Cider House", "Castroville & Comfort, Texas"); footer adds the address and an **Unsubscribe** link automatically |

Club members never get the customer newsletter (they're excluded so nobody
gets the same news twice). If news matters to both groups, write two
versions: members get the member angle (their order, their discount, their
pickup party).

## The editor screen

Subject line · Recipients · toolbar · body (Markdown) · Preview toggle ·
Save Draft. After saving, the campaign page has **Edit**, **Send test** (to
any address) and **Send Now**. Sent campaigns are kept as history and can't
be edited.

Toolbar buttons: **Upload image**, **Past images**, **Two columns**,
**Button**, **Callout box**, **Centered** — each inserts at the cursor.

## Markdown that works

| Write | Gets |
|---|---|
| `## Heading` (or `#`) | Large serif italic heading |
| `### Subheading` (or `####`+) | Smaller heading |
| `**bold**`, `*italic*` | Bold, italic |
| `- item` / `1. item` | Bulleted / numbered list |
| `> text` | Quote |
| `---` | Gold divider line |
| `[text](https://…)` | Link (https, http, mailto or `{{placeholder}}` URLs; anything else becomes `#`) |
| `![alt](https://…)` | Image, full width, centered (https only) |
| `[![alt](https://img)](https://link)` | Clickable image |

A blank line separates paragraphs. Lines next to each other join into one
paragraph — there's no single line break. For stacked details (when / where /
price), put a blank line between them or make them a `- list`. Raw HTML is
escaped and shows as text — don't use it.

## Layout blocks

A block starts with a `:::name` line and ends with a `:::` line. Markdown
works inside. Blocks can't be nested.

**Columns** — 2 or 3, separated by `|||` lines. Side by side on desktop,
stacked top-to-bottom on phones (so put the image first if it should lead on
a phone).

```
:::columns
![Sugar Plum Fairy bottle](https://…)
|||
### Sugar Plum Fairy
Ripe red plums and a touch of cinnamon. Light and easy at 2.9%.
:::
```

**Button** — the first link inside becomes a centered button. One main
button per email; two at most.

```
:::button
[Get Supper Club Tickets](https://ticketscandy.com/e/…)
:::
```

**Callout** — shaded box with a gold left edge, for a deadline, offer or
members-only note.

```
:::callout
**Order deadline:** customize your holiday box by **December 15**.
:::
```

**Center** — centered text, good for a closing line or a short quote.

```
:::center
*See you on the porch.*
:::
```

## Personalization

Type these in the body and each person gets their own:

- `{{firstName}}`, `{{lastName}}`, `{{email}}`

In **customer newsletters** a missing first name becomes "there" ("Hi
there,") and these are **removed from the subject line** (so "Holiday
ciders, {{firstName}}!" goes out as "Holiday ciders!"). Club campaigns fill
them in the subject too.

## Images

- **Upload image** shrinks and re-encodes for email (1200px wide, JPEG; PNG
  if it has transparency, e.g. a logo), hosts it, and inserts the Markdown at
  the cursor with the file name as alt text — rewrite the alt text to
  describe the photo.
- **Past images** shows recent uploads to reuse.
- Product photos from the products admin also work if their URL is https.
- Images fill their column (or the full 600px width). Landscape photos read
  best; tall portrait photos make long emails on phones.
- Use `UPLOAD: description` as the URL in drafts when the owner still needs
  to upload — see SKILL.md.

## Preview, test, send

- **Preview** shows the real email (letterhead, blocks, "Jane" as the sample
  name) with **Desktop / Phone** switches.
- **Send test** sends one copy, marked [Test], with the right letterhead —
  always suggest it, ideally to a Gmail and an Outlook address.
- **Send Now** is immediate; there's no scheduling. A campaign can't be sent
  twice.
- Customer newsletters re-sync the list from Square right before sending and
  go out as one batch through Resend's marketing service (free up to 1,000
  contacts).

## The customer newsletter list

Admin → **Newsletter**:

- **Sync from Square** pulls Square's "Email Subscribers" segment. People
  without an email, duplicates, Square opt-outs and club members are left
  out.
- Filters: Receiving, Unsubscribed, Club members, Left Square list,
  Problems (addresses Resend refused — fix them in Square), All.
- Unsubscribes (link, spam complaint, or **Unsubscribe** next to a name) are
  permanent until the owner clicks **Resubscribe**.
- Newsletters come from the address in Settings → Customer Newsletter
  (`hello@news.hillcountryciderhouse.com`), with replies to
  `hello@hillcountryciderhouse.com`.

## Layout recipes

**Release announcement (customers)**
```
## The holiday ciders are here

Short, warm intro: what's new and when to come try it.

:::columns
![…](https://…)
|||
### Cider one
One or two sentences: fruit, spice, ABV.
:::

:::columns
### Cider two
One or two sentences.
|||
![…](https://…)
:::

:::button
[Plan Your Visit](https://www.hillcountryciderhouse.com/tasting-room)
:::

Cheers,
The Hill Country Cider House team
```
(Alternating image sides reads well on desktop; on phones each stacks
text-under-image or image-under-text — fine either way.)

**Event**
heading with the date → a short pitch → `:::callout` with when / where /
price → `:::button` Get Tickets → one line about what else is happening.

**Three-up lineup**
`:::columns` with three columns, each `![…]`, `### Name`, one short line.
Keep each to ~10 words or it gets cramped.

**Club order reminder (members)**
`:::callout` with the deadline → one sentence on what's in the box → a
`:::button` to `https://club.hillcountryciderhouse.com/member/dashboard`.
(For each member's own order link, the automated "Customization reminder"
email is better — the quarter page's **Send customization reminders**
button sends it.)
