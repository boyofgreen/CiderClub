// Minimal, dependency-free Markdown → HTML converter for email bodies.
//
// Supports the subset newsletters actually need: headings, bold, italic,
// inline code, links, unordered/ordered lists, blockquotes, horizontal rules,
// and paragraphs. Raw HTML in the source is escaped first to prevent injection,
// then our own safe markup is layered on top.
//
// The output elements (h2, p, ul/ol, li, strong, a, hr.rule) map directly onto
// the styles defined in baseTemplate()'s `.body` block, so rendered campaigns
// pick up the club letterhead automatically.
//
// {{placeholder}} tags pass through untouched so per-recipient interpolation can
// run on the rendered HTML at send time.
//
// Layout blocks for newsletters, fenced with ::: lines. Email clients don't
// support CSS layout, so these become plain tables (the .col class lets
// baseTemplate stack them on phones):
//
//   :::columns            two or three side-by-side columns,
//   left column markdown  separated by a ||| line
//   |||
//   right column markdown
//   :::
//
//   :::button             a centered call-to-action button
//   [Get Tickets](https://…)
//   :::
//
//   :::callout            a shaded box for a highlight or offer
//   **Members:** 10% off this weekend.
//   :::
//
//   :::center             centered text
//   …
//   :::

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

// Apply inline markdown to an already-HTML-escaped string.
function inline(s: string): string {
  let out = s
  // images: ![alt](url) — must run before links since the syntax nests.
  // https only (email clients block or distrust anything else); inline
  // max-width so images scale in clients that ignore <style> blocks.
  out = out.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_m, alt: string, url: string) => {
    if (!/^https:\/\//.test(url)) return alt
    return `<img src="${url}" alt="${alt}" style="max-width:100%;height:auto;border:0;display:block;margin:0 auto;" />`
  })
  // links: [text](url) — allow http(s), mailto, root-relative, or a {{var}} url
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, text: string, url: string) => {
    const safe = /^(https?:\/\/|mailto:|\/|\{\{)/.test(url) ? url : '#'
    return `<a href="${safe}">${text}</a>`
  })
  // bold before italic so ** / __ win over single markers
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  out = out.replace(/__([^_]+)__/g, '<strong>$1</strong>')
  // italic
  out = out.replace(/(^|[^*])\*([^*\s][^*]*?)\*/g, '$1<em>$2</em>')
  out = out.replace(/(^|[^_])_([^_\s][^_]*?)_/g, '$1<em>$2</em>')
  // inline code
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>')
  return out
}

export const LAYOUT_BLOCKS = ['columns', 'button', 'callout', 'center'] as const
type LayoutBlock = (typeof LAYOUT_BLOCKS)[number]

const OPEN_BLOCK = /^:::\s*([a-z]+)\s*$/i
const CLOSE_BLOCK = /^:::\s*$/
const COLUMN_BREAK = /^\|\|\|\s*$/

/** Render one ::: block. Content inside goes through the normal converter, so it's escaped the same way. */
function renderLayoutBlock(kind: LayoutBlock, body: string[]): string {
  if (kind === 'columns') {
    const cols: string[][] = [[]]
    for (const l of body) {
      if (COLUMN_BREAK.test(l.trim())) cols.push([])
      else cols[cols.length - 1].push(l)
    }
    const used = cols.slice(0, 3)
    const width = Math.floor(100 / used.length)
    const gutter = 10
    const cells = used
      .map((c, i) => {
        const pad = `0 ${i === used.length - 1 ? 0 : gutter}px 0 ${i === 0 ? 0 : gutter}px`
        return `<td class="col" width="${width}%" valign="top" style="width:${width}%;vertical-align:top;padding:${pad};">${markdownToHtml(c.join('\n'))}</td>`
      })
      .join('')
    return `<table role="presentation" class="cols" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;margin:0 0 14px;"><tr>${cells}</tr></table>`
  }

  if (kind === 'button') {
    const m = /\[([^\]]+)\]\(([^)\s]+)\)/.exec(body.join(' '))
    if (!m) return ''
    const url = /^(https?:\/\/|mailto:|\{\{)/.test(m[2]) ? m[2].replace(/"/g, '%22') : '#'
    return `<p style="text-align:center"><a class="btn" href="${url}">${escapeHtml(m[1])}</a></p>`
  }

  const inner = markdownToHtml(body.join('\n'))
  if (kind === 'callout') {
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;margin:0 0 16px;"><tr><td class="callout" style="background:#efe6cf;border-left:3px solid #c9a14a;padding:16px 20px;">${inner}</td></tr></table>`
  }
  return `<div style="text-align:center">${inner}</div>` // center
}

export function markdownToHtml(md: string): string {
  const lines = (md ?? '').replace(/\r\n/g, '\n').split('\n')
  const blocks: string[] = []

  let para: string[] = []
  let listType: 'ul' | 'ol' | null = null
  let listItems: string[] = []
  let quote: string[] = []

  const flushPara = () => {
    if (para.length) {
      blocks.push(`<p>${inline(escapeHtml(para.join(' ')))}</p>`)
      para = []
    }
  }
  const flushList = () => {
    if (listType) {
      const items = listItems.map((li) => `<li>${inline(escapeHtml(li))}</li>`).join('')
      blocks.push(`<${listType}>${items}</${listType}>`)
      listType = null
      listItems = []
    }
  }
  const flushQuote = () => {
    if (quote.length) {
      blocks.push(`<blockquote>${inline(escapeHtml(quote.join(' ')))}</blockquote>`)
      quote = []
    }
  }
  const flushAll = () => {
    flushPara()
    flushList()
    flushQuote()
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trimEnd()

    // ::: layout block — gather everything up to the closing ::: line
    const open = OPEN_BLOCK.exec(line.trim())
    if (open && (LAYOUT_BLOCKS as readonly string[]).includes(open[1].toLowerCase())) {
      flushAll()
      const body: string[] = []
      let j = i + 1
      while (j < lines.length && !CLOSE_BLOCK.test(lines[j].trim())) body.push(lines[j++])
      blocks.push(renderLayoutBlock(open[1].toLowerCase() as LayoutBlock, body))
      i = j // skip the closing ::: (or run off the end if it was never closed)
      continue
    }

    // blank line ends any open block
    if (!line.trim()) {
      flushAll()
      continue
    }

    // heading (# … ######)
    const heading = /^(#{1,6})\s+(.*)$/.exec(line)
    if (heading) {
      flushAll()
      const tag = heading[1].length <= 2 ? 'h2' : 'h3'
      blocks.push(`<${tag}>${inline(escapeHtml(heading[2]))}</${tag}>`)
      continue
    }

    // horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line.trim())) {
      flushAll()
      blocks.push('<hr class="rule" />')
      continue
    }

    // blockquote
    const bq = /^>\s?(.*)$/.exec(line)
    if (bq) {
      flushPara()
      flushList()
      quote.push(bq[1])
      continue
    }

    // unordered list item
    const ul = /^[-*+]\s+(.*)$/.exec(line)
    if (ul) {
      flushPara()
      flushQuote()
      if (listType !== 'ul') {
        flushList()
        listType = 'ul'
      }
      listItems.push(ul[1])
      continue
    }

    // ordered list item
    const ol = /^\d+\.\s+(.*)$/.exec(line)
    if (ol) {
      flushPara()
      flushQuote()
      if (listType !== 'ol') {
        flushList()
        listType = 'ol'
      }
      listItems.push(ol[1])
      continue
    }

    // otherwise, part of a paragraph
    flushList()
    flushQuote()
    para.push(line.trim())
  }

  flushAll()
  return blocks.join('\n')
}
