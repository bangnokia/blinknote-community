// Kanban 2.0 for Blink Note.
// A ```kanban fence holds a plain Markdown board: `## Column` headings followed
// by list items. Plain Markdown stays the single source of truth — dragging
// cards, toggling checkboxes, adding cards/columns, and inline editing all
// rewrite the exact lines inside the fence so sync, diffs, and export stay clean.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const SVG_NS = 'http://www.w3.org/2000/svg'
const DONE_COL_RE = /^(done|completed?|finished|closed)$/i

const pad = (n) => (n < 10 ? '0' : '') + n
const localDate = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())

function parseDay(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
  if (!m) return null
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return localDate(d) === text ? d : null
}

// ---------------------------------------------------------------------------
// Parsing (with exact line ranges inside the fence body)

const HEADING = /^\s{0,3}(#{1,6})(?:\s+(.*?))?(?:\s+#+)?\s*$/
const LIST_ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(?:\[([ xX\-/>])\]\s*)?(.*)$/
const EMPTY_TASK = /^(\s*)(?:[-*+]|\d{1,9}[.)])\s*(?:\[([ xX\-/>])\])?\s*$/
const WIP = /\s*\((\d{1,3})\)$/

function indentWidth(ws) {
  let n = 0
  for (let i = 0; i < ws.length; i++) n += ws[i] === '\t' ? 4 : 1
  return n
}

function parseBoard(source) {
  const lines = String(source || '').replace(/\r\n?/g, '\n').split('\n')
  const board = { title: '', columns: [], lineCount: lines.length }
  let column = null
  let card = null
  let inComment = false

  const ensureColumn = (headingLine) => {
    if (!column) {
      column = { title: '', limit: 0, headingLine, endLine: headingLine, cards: [] }
      board.columns.push(column)
    }
    return column
  }

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]
    const trimmed = raw.trim()
    if (inComment) {
      if (trimmed.slice(-2) === '%%') inComment = false
      continue
    }
    if (trimmed.slice(0, 2) === '%%') {
      if (trimmed.length < 4 || trimmed.slice(-2) !== '%%') inComment = true
      continue
    }
    if (!trimmed) continue
    if (/^(```|~~~|---+$|\*\*\*+$|___+$|\*\*complete\*\*$)/i.test(trimmed)) continue

    const heading = HEADING.exec(raw)
    if (heading) {
      card = null
      if (heading[1].length === 1 && !board.title && !board.columns.length) {
        board.title = heading[2] || ''
        continue
      }
      let title = heading[2] || ''
      let limit = 0
      const wip = WIP.exec(title)
      if (wip && wip.index > 0) {
        limit = Number(wip[1])
        title = title.slice(0, wip.index)
      }
      column = { title: title.trim(), limit, headingLine: i, endLine: i, cards: [] }
      board.columns.push(column)
      continue
    }

    if (EMPTY_TASK.test(raw)) continue

    const item = LIST_ITEM.exec(raw)
    if (item) {
      const nested = indentWidth(item[1]) >= 2 && card
      if (nested) {
        const mark = item[3]
        card.subs.push({
          line: i,
          text: item[4].trim(),
          task: mark !== undefined,
          done: mark === 'x' || mark === 'X',
        })
        card.endLine = i
        if (column) column.endLine = i
      } else {
        const col = ensureColumn(-1)
        const mark = item[3]
        card = {
          startLine: i,
          endLine: i,
          text: item[4].trim(),
          task: mark !== undefined,
          done: mark === 'x' || mark === 'X',
          subs: [],
        }
        col.cards.push(card)
        col.endLine = i
      }
      continue
    }

    if (card && /^\s/.test(raw)) {
      card.text += (card.text ? ' ' : '') + trimmed
      card.endLine = i
      if (column) column.endLine = i
      continue
    }

    const col = ensureColumn(-1)
    card = { startLine: i, endLine: i, text: trimmed, task: false, done: false, subs: [] }
    col.cards.push(card)
    col.endLine = i
  }

  for (const col of board.columns) {
    col.cards = col.cards.filter((c) => c.text || c.subs.length)
  }
  return board
}

// Finds the exact ```kanban fence in a note matching `expectedSource`.
function findKanbanFence(noteText, expectedSource) {
  const eol = noteText.includes('\r\n') ? '\r\n' : '\n'
  const lines = noteText.split(/\r?\n/)
  const normExpected = String(expectedSource || '').replace(/\r\n?/g, '\n')
  const matches = []

  for (let i = 0; i < lines.length; i++) {
    const m = /^([ \t]*)(`{3,}|~{3,})\s*kanban\s*$/i.exec(lines[i])
    if (!m) continue
    const ch = m[2][0]
    const len = m[2].length
    let end = -1
    for (let j = i + 1; j < lines.length; j++) {
      const close = /^([ \t]*)(`{3,}|~{3,})\s*$/.exec(lines[j])
      if (close && close[2][0] === ch && close[2].length >= len) {
        end = j
        break
      }
    }
    if (end < 0) continue
    const bodyLines = lines.slice(i + 1, end)
    if (bodyLines.join('\n') === normExpected) {
      matches.push({ start: i, end, bodyLines })
    }
    i = end
  }
  if (!matches.length) return null
  return { eol, lines, fence: matches[0] }
}

// ---------------------------------------------------------------------------
// Inline tokens

const INLINE = new RegExp(
  [
    '\\[\\[([^\\]\\n]+?)\\]\\]',
    '`([^`\\n]+)`',
    '\\*\\*([^*\\n]+)\\*\\*',
    '__([^_\\n]+)__',
    '~~([^~\\n]+)~~',
    '==([^=\\n]+)==',
    '\\*([^*\\s][^*\\n]*)\\*',
    '\\[([^\\]\\n]+)\\]\\([^)\\s]*\\)',
    '(^|\\s)@(?:\\{(\\d{4}-\\d{2}-\\d{2})\\}|\\[\\[(\\d{4}-\\d{2}-\\d{2})\\]\\]|(\\d{4}-\\d{2}-\\d{2}))(?![\\w-])',
    '(^|\\s)#([^\\s#.,;:!?()\\[\\]{}"\'`<>]*[^\\s#.,;:!?()\\[\\]{}"\'`<>\\d][^\\s#.,;:!?()\\[\\]{}"\'`<>]*)',
  ].join('|'),
  'g',
)

function tokenize(text) {
  const out = []
  let last = 0
  INLINE.lastIndex = 0
  let m
  while ((m = INLINE.exec(text))) {
    let start = m.index
    if (m[9] !== undefined) start += m[9].length
    else if (m[13] !== undefined) start += m[13].length
    if (start > last) out.push({ type: 'text', value: text.slice(last, start) })
    if (m[1] !== undefined) out.push({ type: 'wiki', value: m[1] })
    else if (m[2] !== undefined) out.push({ type: 'code', value: m[2] })
    else if (m[3] !== undefined || m[4] !== undefined) out.push({ type: 'bold', value: m[3] || m[4] })
    else if (m[5] !== undefined) out.push({ type: 'strike', value: m[5] })
    else if (m[6] !== undefined) out.push({ type: 'mark', value: m[6] })
    else if (m[7] !== undefined) out.push({ type: 'italic', value: m[7] })
    else if (m[8] !== undefined) out.push({ type: 'text', value: m[8] })
    else if (m[14] !== undefined) out.push({ type: 'tag', value: m[14] })
    else {
      const day = m[10] || m[11] || m[12]
      out.push(parseDay(day) ? { type: 'due', value: day } : { type: 'text', value: '@' + day })
    }
    last = INLINE.lastIndex
    if (m[0].length === 0) INLINE.lastIndex++
  }
  if (last < text.length) out.push({ type: 'text', value: text.slice(last) })
  return out
}

function wikiParts(raw) {
  const bar = raw.indexOf('|')
  const target = (bar >= 0 ? raw.slice(0, bar) : raw).trim()
  const alias = bar >= 0 ? raw.slice(bar + 1).trim() : ''
  const page = target.split('#')[0].split('^')[0].trim()
  return { page, label: alias || target.replace(/#\^?/, ' › ') || page }
}

// ---------------------------------------------------------------------------
// DOM helpers

function el(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

const ICONS = {
  check: ['M5 13l4 4L19 7'],
  plus: ['M12 5v14', 'M5 12h14'],
  more: ['M5 12h.01', 'M12 12h.01', 'M19 12h.01'],
  code: ['M16 18l6-6-6-6', 'M8 6l-6 6 6 6'],
}

function svgIcon(name, size, stroke) {
  const s = document.createElementNS(SVG_NS, 'svg')
  s.setAttribute('viewBox', '0 0 24 24')
  s.setAttribute('width', String(size || 13))
  s.setAttribute('height', String(size || 13))
  s.setAttribute('fill', 'none')
  s.setAttribute('stroke', 'currentColor')
  s.setAttribute('stroke-width', String(stroke || 2))
  s.setAttribute('stroke-linecap', 'round')
  s.setAttribute('stroke-linejoin', 'round')
  s.setAttribute('aria-hidden', 'true')
  s.setAttribute('focusable', 'false')
  const paths = ICONS[name] || []
  for (let i = 0; i < paths.length; i++) {
    const p = document.createElementNS(SVG_NS, 'path')
    p.setAttribute('d', paths[i])
    s.appendChild(p)
  }
  return s
}

function dueInfo(day, done) {
  const date = parseDay(day)
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const diff = Math.round((date.getTime() - today.getTime()) / 86400000)
  const sameYear = date.getFullYear() === today.getFullYear()
  const formatted = MONTHS[date.getMonth()] + ' ' + date.getDate() + (sameYear ? '' : ' ' + date.getFullYear())
  let label = formatted
  let state = 'later'
  if (diff === 0) { label = 'Today'; state = 'today' }
  else if (diff === 1) { label = 'Tomorrow'; state = 'soon' }
  else if (diff === -1) { label = 'Yesterday'; state = 'overdue' }
  else if (diff < 0) state = 'overdue'
  else if (diff <= 7) state = 'soon'
  if (done) state = 'done'
  return { label, state }
}

function renderInline(target, tokens, chips, done, interactive) {
  let prev = null
  const appendText = (value) => {
    if (!value) return
    if (prev && prev.nodeType === 3) prev.nodeValue += value
    else {
      prev = document.createTextNode(value)
      target.append(prev)
    }
  }
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]
    if (t.type === 'tag' && chips) { chips.tags.push(t.value); continue }
    if (t.type === 'due' && chips) { chips.dues.push(t.value); continue }
    if (t.type === 'text') {
      let s = t.value
      if (!prev) s = s.replace(/^\s+/, '')
      if (i === tokens.length - 1) s = s.replace(/\s+$/, '')
      appendText(s.replace(/\s{2,}/g, ' '))
      continue
    }
    if (t.type === 'wiki') {
      const part = wikiParts(t.value)
      const link = interactive ? el('button', 'bnkb-link', part.label) : el('span', 'bnkb-link', part.label)
      if (interactive) {
        link.type = 'button'
        link.dataset.bnkbTarget = part.page
        link.title = 'Open ' + part.page
      }
      target.append(link)
      prev = link
      continue
    }
    const tag = t.type === 'code' ? 'code' : t.type === 'bold' ? 'strong' : t.type === 'italic' ? 'em' : t.type === 'strike' ? 's' : 'mark'
    const cls = t.type === 'code' ? 'bnkb-code' : t.type === 'mark' ? 'bnkb-mark' : ''
    const node = el(tag, cls, t.value)
    target.append(node)
    prev = node
  }
  if (prev && prev.nodeType === 3) prev.nodeValue = prev.nodeValue.replace(/\s+$/, '')
}

// ---------------------------------------------------------------------------
// Styles

const CSS = `
.blinknote-diagram:has(.bnkb){max-width:none;overflow:visible}
.bnkb{box-sizing:border-box;white-space:normal;font-family:var(--blinknote-font-ui);color:var(--blinknote-text);line-height:1.45;-webkit-user-select:none;user-select:none}
.bnkb *,.bnkb *::before,.bnkb *::after{box-sizing:border-box}
.bnkb button{appearance:none;-webkit-appearance:none;margin:0;font-family:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}
.bnkb button:focus-visible,.bnkb input:focus-visible{outline:2px solid var(--blinknote-accent);outline-offset:1px}
.bnkb-inner{width:fit-content;max-width:100%;margin:0 auto}
.bnkb-top{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0 2px 10px;min-height:22px}
.bnkb-title{font-family:var(--blinknote-font-heading);font-size:15px;font-weight:600;color:var(--blinknote-text);min-width:0;overflow-wrap:anywhere}
.bnkb-top-meta{display:flex;align-items:center;gap:10px;flex-shrink:0;font-size:12px;color:var(--blinknote-text-muted)}
.bnkb-summary{font-variant-numeric:tabular-nums}
.bnkb-edit-md{display:inline-flex;align-items:center;gap:5px;height:24px;padding:0 8px;border:1px solid var(--blinknote-border);border-radius:var(--blinknote-radius-sm);background:transparent;color:var(--blinknote-text-muted);font-size:12px;font-weight:500;cursor:pointer;transition:background-color var(--blinknote-dur-fast) ease,color var(--blinknote-dur-fast) ease}
.bnkb-edit-md:hover{background:var(--blinknote-item-hover);color:var(--blinknote-text)}
.bnkb-edit-md:focus-visible{outline:2px solid var(--blinknote-accent);outline-offset:1px}
.bnkb-board{display:flex;align-items:flex-start;gap:12px;overflow-x:auto;overflow-y:hidden;padding:2px 2px 12px;scroll-snap-type:x proximity;scroll-padding:0 2px;-webkit-overflow-scrolling:touch;overscroll-behavior-x:contain}
.bnkb-col{flex:0 0 296px;width:296px;min-width:0;scroll-snap-align:start;background:var(--blinknote-surface);border:1px solid var(--blinknote-border-soft);border-radius:var(--blinknote-radius-lg);padding:10px 8px 8px;transition:border-color var(--blinknote-dur-fast) ease,background-color var(--blinknote-dur-fast) ease}
.bnkb-col.is-drop-over{border-color:var(--blinknote-accent);background:var(--blinknote-accent-soft)}
.bnkb-col-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:0 4px 8px}
.bnkb-col-title{margin:0;font-family:var(--blinknote-font-ui);font-size:13px;font-weight:600;line-height:1.35;color:var(--blinknote-text-secondary);min-width:0;overflow-wrap:anywhere}
.bnkb-count{flex-shrink:0;min-width:20px;padding:1px 7px;text-align:center;border-radius:var(--blinknote-radius-pill);background:var(--blinknote-surface-subtle);color:var(--blinknote-text-muted);font-size:11px;font-weight:500;line-height:16px;font-variant-numeric:tabular-nums}
.bnkb-count[data-state="over"]{background:var(--blinknote-warning-soft);color:var(--blinknote-warning)}
.bnkb-cards{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px;min-height:24px}
.bnkb-card{position:relative;margin:0;padding:9px 10px;background:var(--blinknote-surface-elevated);border:1px solid var(--blinknote-border);border-radius:var(--blinknote-radius-md);box-shadow:var(--blinknote-shadow-xs,none);font-size:14px;transition:opacity var(--blinknote-dur-fast) ease,border-color var(--blinknote-dur-fast) ease,box-shadow var(--blinknote-dur-fast) ease}
.bnkb-card[draggable="true"]{cursor:grab}
.bnkb-card[draggable="true"]:active{cursor:grabbing}
.bnkb-card.is-dragging{opacity:0.4}
.bnkb-card.is-drop-before::before,.bnkb-card.is-drop-after::after{content:'';position:absolute;left:2px;right:2px;height:2px;border-radius:2px;background:var(--blinknote-accent);pointer-events:none}
.bnkb-card.is-drop-before::before{top:-4px}
.bnkb-card.is-drop-after::after{bottom:-4px}
.bnkb-card-row{display:flex;align-items:flex-start;gap:8px}
.bnkb-card-body{flex:1 1 auto;min-width:0}
.bnkb-card-text{overflow-wrap:anywhere;color:var(--blinknote-text);line-height:20px}
.bnkb-card.is-done{background:transparent;box-shadow:none;border-color:var(--blinknote-border-soft)}
.bnkb-card.is-done .bnkb-card-text{color:var(--blinknote-text-muted);text-decoration:line-through;text-decoration-color:var(--blinknote-text-faint)}
.bnkb-check{position:relative;flex-shrink:0;display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;margin-top:2px;padding:0;border:1.5px solid var(--blinknote-border-strong);border-radius:var(--blinknote-radius-pill);background:transparent;color:var(--blinknote-on-accent);transition:background-color var(--blinknote-dur-fast) ease,border-color var(--blinknote-dur-fast) ease}
.bnkb-check::before{content:'';position:absolute;inset:-6px}
.bnkb-check:hover{border-color:var(--blinknote-accent)}
.bnkb-check[data-done="true"]{background:var(--blinknote-accent);border-color:var(--blinknote-accent)}
.bnkb-check svg{opacity:0}
.bnkb-check[data-done="true"] svg{opacity:1}
.bnkb-card-more{flex-shrink:0;display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;margin:-2px -4px 0 0;padding:0;border:0;border-radius:var(--blinknote-radius-xs);background:transparent;color:var(--blinknote-text-muted);opacity:0;transition:opacity var(--blinknote-dur-fast) ease,background-color var(--blinknote-dur-fast) ease}
.bnkb-card:hover .bnkb-card-more,.bnkb-card:focus-within .bnkb-card-more,.bnkb-card.is-menu-open .bnkb-card-more{opacity:1}
.bnkb-card-more:hover{background:var(--blinknote-item-hover);color:var(--blinknote-text)}
.bnkb-meta{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px}
.bnkb-chip{display:inline-block;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:1px 7px;border-radius:var(--blinknote-radius-pill);background:var(--blinknote-surface-subtle);color:var(--blinknote-text-secondary);font-size:11px;font-weight:500;line-height:16px;font-variant-numeric:tabular-nums}
.bnkb-tag{background:var(--blinknote-accent-soft);color:var(--blinknote-accent)}
.bnkb-due[data-state="overdue"]{background:var(--blinknote-danger-soft);color:var(--blinknote-danger)}
.bnkb-due[data-state="today"]{background:var(--blinknote-warning-soft);color:var(--blinknote-warning)}
.bnkb-due[data-state="soon"]{color:var(--blinknote-text)}
.bnkb-progress[data-state="complete"]{background:var(--blinknote-success-soft);color:var(--blinknote-success)}
.bnkb-card.is-done .bnkb-chip{background:transparent;color:var(--blinknote-text-faint);padding-left:0}
.bnkb-subs{list-style:none;margin:6px 0 0;padding:0;display:flex;flex-direction:column;gap:4px}
.bnkb-sub{display:flex;align-items:flex-start;gap:6px;font-size:13px;line-height:18px;color:var(--blinknote-text-secondary);overflow-wrap:anywhere}
.bnkb-sub .bnkb-check{width:14px;height:14px;margin-top:2px}
.bnkb-sub.is-note::before{content:'·';color:var(--blinknote-text-faint)}
.bnkb-sub.is-done .bnkb-sub-text{color:var(--blinknote-text-faint);text-decoration:line-through}
.bnkb-code{font-family:var(--blinknote-font-mono);font-size:12px;padding:0 4px;border-radius:var(--blinknote-radius-xs);background:var(--blinknote-code-bg)}
.bnkb-mark{background:var(--blinknote-highlight);color:inherit;border-radius:2px;padding:0 2px}
.bnkb-link{all:unset;display:inline;cursor:pointer;color:var(--blinknote-accent);background:var(--blinknote-accent-soft);padding:0 4px;border-radius:var(--blinknote-radius-xs);overflow-wrap:anywhere;-webkit-tap-highlight-color:transparent}
.bnkb-link:hover{text-decoration:underline;text-underline-offset:3px}
.bnkb-card.is-done .bnkb-link{color:var(--blinknote-text-muted);background:transparent;padding:0}
.bnkb-col-empty{margin:0;padding:14px 8px;text-align:center;font-size:12px;color:var(--blinknote-text-faint);border:1px dashed var(--blinknote-border);border-radius:var(--blinknote-radius-md)}
.bnkb-add-trigger{display:flex;align-items:center;justify-content:center;width:100%;height:28px;margin-top:6px;padding:0;border:0;border-radius:var(--blinknote-radius-md);background:transparent;color:var(--blinknote-text-faint);transition:background-color var(--blinknote-dur-fast) ease,color var(--blinknote-dur-fast) ease}
.bnkb-add-trigger:hover{background:var(--blinknote-item-hover);color:var(--blinknote-text)}
.bnkb-inline-form{margin-top:6px;display:flex;flex-direction:column;gap:6px}
.bnkb-col-add-bar{display:flex;align-items:center;gap:6px;margin:0 2px 10px auto;max-width:320px}
.bnkb-col-add-bar .bnkb-inline-input{flex:1;min-width:0;padding:5px 9px}
.bnkb-inline-input{width:100%;padding:7px 9px;border:1px solid var(--blinknote-border-strong);border-radius:var(--blinknote-radius-md);background:var(--blinknote-surface-elevated);color:var(--blinknote-text);font-family:inherit;font-size:13px;line-height:1.4;-webkit-user-select:text;user-select:text}
.bnkb-inline-input::placeholder{color:var(--blinknote-text-faint)}
.bnkb-inline-actions{display:flex;align-items:center;gap:6px}
.bnkb-btn-pri{height:26px;padding:0 10px;border:0;border-radius:var(--blinknote-radius-sm);background:var(--blinknote-accent);color:var(--blinknote-on-accent);font-size:12px;font-weight:500}
.bnkb-btn-pri:hover{background:var(--blinknote-accent-hover)}
.bnkb-btn-sec{height:26px;padding:0 8px;border:0;border-radius:var(--blinknote-radius-sm);background:transparent;color:var(--blinknote-text-muted);font-size:12px;font-weight:500}
.bnkb-btn-sec:hover{background:var(--blinknote-item-hover);color:var(--blinknote-text)}
.bnkb-menu{position:fixed;z-index:var(--blinknote-z-floating,40);min-width:156px;padding:4px;border:1px solid var(--blinknote-border);border-radius:var(--blinknote-radius-md);background:var(--blinknote-surface-elevated);box-shadow:var(--blinknote-shadow-md);font-family:var(--blinknote-font-ui);font-size:13px;color:var(--blinknote-text)}
.bnkb-menu-label{padding:5px 8px 3px;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.04em;color:var(--blinknote-text-faint)}
.bnkb-menu button{appearance:none;-webkit-appearance:none;display:flex;align-items:center;width:100%;padding:6px 8px;border:0;border-radius:var(--blinknote-radius-xs);background:transparent;color:var(--blinknote-text);font:inherit;font-weight:500;text-align:left;cursor:pointer}
.bnkb-menu button:hover{background:var(--blinknote-item-hover)}
.bnkb-menu button.is-danger{color:var(--blinknote-danger)}
.bnkb-menu-sep{height:1px;margin:4px 0;background:var(--blinknote-border-soft)}
.bnkb-empty{padding:18px 16px;text-align:center;border:1px dashed var(--blinknote-border-strong);border-radius:var(--blinknote-radius-lg);background:var(--blinknote-surface)}
.bnkb-empty p{margin:0}
.bnkb-empty-title{font-size:14px;font-weight:600;color:var(--blinknote-text-secondary)}
.bnkb-empty-text{margin-top:4px;font-size:13px;color:var(--blinknote-text-muted)}
.bnkb-empty-hint{margin-top:8px;font-size:12px;color:var(--blinknote-text-faint)}
@media (max-width:600px){.bnkb-inner{width:100%}.bnkb-top{flex-wrap:wrap;gap:8px}.bnkb-board{scroll-snap-type:x mandatory;gap:8px}.bnkb-col{flex:0 0 82%;width:82%;max-width:none}}
@media (hover:none),(pointer:coarse){.bnkb-card-more{opacity:1;width:30px;height:30px}.bnkb-check{width:20px;height:20px}.bnkb-menu button{min-height:38px}}
`

export default {
  kind: 'plugin',
  id: 'community.kanban',
  name: 'Kanban',
  description: 'Full-width interactive Kanban board from a ```kanban block with drag-and-drop, checkboxes, inline card/column creation, tags, and [[links]].',
  version: '2.0.3',
  apiVersion: 2,

  activate(ctx) {
    ctx.addStyle(CSS)

    const canWrite = typeof ctx.vault.writeNote === 'function'
    const noteQueues = new Map()
    const enqueue = (noteId, fn) => {
      const prev = noteQueues.get(noteId) || Promise.resolve()
      const next = prev.then(fn, fn)
      noteQueues.set(noteId, next)
      next.finally(() => { if (noteQueues.get(noteId) === next) noteQueues.delete(noteId) })
      return next
    }

    // Shared floating card menu (Move to column / Edit / Delete)
    let openMenu = null
    let openMenuCard = null
    const closeMenu = () => {
      if (openMenu && openMenu.parentNode) openMenu.parentNode.removeChild(openMenu)
      if (openMenuCard) openMenuCard.classList.remove('is-menu-open')
      openMenu = null
      openMenuCard = null
      document.removeEventListener('pointerdown', onMenuOutside, true)
      document.removeEventListener('keydown', onMenuEsc, true)
      window.removeEventListener('resize', closeMenu)
    }
    const onMenuOutside = (e) => { if (openMenu && !openMenu.contains(e.target)) closeMenu() }
    const onMenuEsc = (e) => { if (e.key === 'Escape' && openMenu) { e.preventDefault(); e.stopPropagation(); closeMenu() } }
    ctx.onDispose(closeMenu)

    ctx.registerCodeBlockRenderer('kanban', (host, source, context) => {
      const editor = Boolean(context && context.editor)
      const writable = editor && canWrite
      let currentSource = String(source || '')
      let board = parseBoard(currentSource)

      const mutateBoard = (transform) => {
        const noteId = ctx.vault.getActiveNoteId()
        if (!noteId || !canWrite) return Promise.resolve(false)
        return enqueue(noteId, async () => {
          const text = await ctx.vault.readNote(noteId)
          if (typeof text !== 'string') return false
          const hit = findKanbanFence(text, currentSource)
          if (!hit) return false
          const nextBodyLines = transform([...hit.fence.bodyLines], parseBoard(hit.fence.bodyLines.join('\n')))
          if (!nextBodyLines) return false
          const nextLines = [
            ...hit.lines.slice(0, hit.fence.start + 1),
            ...nextBodyLines,
            ...hit.lines.slice(hit.fence.end),
          ]
          const nextSource = nextBodyLines.join('\n')
          const ok = await ctx.vault.writeNote(noteId, nextLines.join(hit.eol))
          if (ok) {
            currentSource = nextSource
            board = parseBoard(currentSource)
          }
          return ok
        })
      }

      const toggleLineCheck = (lineIdx) => mutateBoard((lines) => {
        if (lineIdx < 0 || lineIdx >= lines.length) return null
        const next = lines[lineIdx].replace(/^(\s*(?:[-*+]|\d{1,9}[.)])\s+\[)([ xX\-/>])(\])/, (_, a, mark, b) => a + (mark === 'x' || mark === 'X' ? ' ' : 'x') + b)
        if (next === lines[lineIdx]) return null
        lines[lineIdx] = next
        return lines
      })

      const moveCard = (fromColIdx, fromCardIdx, toColIdx, toCardIdx) => mutateBoard((lines, b) => {
        const srcCol = b.columns[fromColIdx]
        const dstCol = b.columns[toColIdx]
        if (!srcCol || !dstCol) return null
        const card = srcCol.cards[fromCardIdx]
        if (!card) return null
        if (fromColIdx === toColIdx && (toCardIdx === fromCardIdx || toCardIdx === fromCardIdx + 1)) return null

        const block = lines.slice(card.startLine, card.endLine + 1)
        const blockLen = block.length

        // Auto-check when dragged into a Done column; auto-uncheck when dragged out of Done.
        const movingIntoDone = DONE_COL_RE.test(dstCol.title) && !DONE_COL_RE.test(srcCol.title)
        const movingOutOfDone = DONE_COL_RE.test(srcCol.title) && !DONE_COL_RE.test(dstCol.title)
        if (card.task && (movingIntoDone || movingOutOfDone)) {
          block[0] = block[0].replace(/^(\s*(?:[-*+]|\d{1,9}[.)])\s+\[)([ xX\-/>])(\])/, '$1' + (movingIntoDone ? 'x' : ' ') + '$3')
        }

        // Compute target insertion line index BEFORE removing the source block.
        let insertAt
        if (toCardIdx >= dstCol.cards.length) {
          insertAt = dstCol.cards.length
            ? dstCol.cards[dstCol.cards.length - 1].endLine + 1
            : dstCol.headingLine + 1
        } else {
          insertAt = dstCol.cards[toCardIdx].startLine
        }

        lines.splice(card.startLine, blockLen)
        if (insertAt > card.startLine) insertAt -= blockLen
        lines.splice(Math.max(0, Math.min(lines.length, insertAt)), 0, ...block)
        return lines
      })

      const addCardToColumn = (colIdx, rawText) => {
        const text = rawText.trim()
        if (!text) return Promise.resolve(false)
        return mutateBoard((lines, b) => {
          const col = b.columns[colIdx]
          if (!col) return null
          const insertAt = col.cards.length
            ? col.cards[col.cards.length - 1].endLine + 1
            : col.headingLine + 1
          const prefix = DONE_COL_RE.test(col.title) ? '- [x] ' : '- [ ] '
          lines.splice(Math.max(0, Math.min(lines.length, insertAt)), 0, prefix + text)
          return lines
        })
      }

      const addColumn = (rawTitle) => {
        const title = rawTitle.trim()
        if (!title) return Promise.resolve(false)
        return mutateBoard((lines) => {
          if (lines.length && lines[lines.length - 1].trim() !== '') lines.push('')
          lines.push('## ' + title)
          return lines
        })
      }

      const editCardText = (colIdx, cardIdx, newText) => {
        const clean = newText.trim()
        if (!clean) return Promise.resolve(false)
        return mutateBoard((lines, b) => {
          const card = b.columns[colIdx]?.cards[cardIdx]
          if (!card) return null
          const raw = lines[card.startLine]
          const m = /^(\s*(?:[-*+]|\d{1,9}[.)])\s+(?:\[[ xX\-/>]\]\s*)?)/.exec(raw)
          lines[card.startLine] = (m ? m[1] : '- [ ] ') + clean
          return lines
        })
      }

      const deleteCard = (colIdx, cardIdx) => mutateBoard((lines, b) => {
        const card = b.columns[colIdx]?.cards[cardIdx]
        if (!card) return null
        lines.splice(card.startLine, card.endLine - card.startLine + 1)
        return lines
      })

      // Drag state
      let dragSrc = null
      let dropTarget = null
      const clearDropIndicators = (rootEl) => {
        rootEl.querySelectorAll('.is-drop-before,.is-drop-after,.is-drop-over').forEach((n) => {
          n.classList.remove('is-drop-before', 'is-drop-after', 'is-drop-over')
        })
      }

      const root = el('div', 'bnkb' + (editor ? ' is-editor' : ''))

      const buildUI = () => {
        root.textContent = ''
        if (!board.columns.length) {
          const box = el('div', 'bnkb-empty')
          box.append(
            el('p', 'bnkb-empty-title', 'Empty Kanban board'),
            el('p', 'bnkb-empty-text', 'Add ## headings for columns and - [ ] items for cards.'),
            el('p', 'bnkb-empty-hint', editor ? 'Click Edit Markdown to start.' : ''),
          )
          root.append(box)
          return
        }

        let tasks = 0, done = 0
        for (const col of board.columns) {
          for (const card of col.cards) {
            if (card.task) tasks++
            if (card.done) done++
          }
        }

        const inner = el('div', 'bnkb-inner')

        let colAddBar = null
        if (board.title || tasks || editor) {
          const top = el('div', 'bnkb-top')
          const title = el('div', 'bnkb-title')
          if (board.title) renderInline(title, tokenize(board.title), null, false, editor)
          top.append(title)
          const right = el('div', 'bnkb-top-meta')
          if (tasks) right.append(el('span', 'bnkb-summary', done + ' of ' + tasks + ' done'))
          if (writable) {
            const addColBtn = el('button', 'bnkb-edit-md')
            addColBtn.type = 'button'
            addColBtn.title = 'Add column'
            addColBtn.setAttribute('aria-label', 'Add column')
            addColBtn.append(svgIcon('plus', 12, 2), el('span', '', 'Column'))
            addColBtn.addEventListener('click', (e) => {
              e.stopPropagation()
              if (colAddBar) { colAddBar.remove(); colAddBar = null; return }
              const bar = el('form', 'bnkb-col-add-bar')
              const input = el('input', 'bnkb-inline-input')
              input.type = 'text'
              input.placeholder = 'New column name'
              const saveBtn = el('button', 'bnkb-btn-pri', 'Add')
              saveBtn.type = 'submit'
              const cancelBtn = el('button', 'bnkb-btn-sec', 'Cancel')
              cancelBtn.type = 'button'
              cancelBtn.addEventListener('click', () => { bar.remove(); colAddBar = null })
              input.addEventListener('keydown', (ev) => {
                if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); bar.remove(); colAddBar = null }
              })
              bar.addEventListener('submit', async (ev) => {
                ev.preventDefault()
                const val = input.value.trim()
                if (!val) return
                saveBtn.disabled = true
                const ok = await addColumn(val)
                if (!ok) saveBtn.disabled = false
              })
              bar.append(input, saveBtn, cancelBtn)
              top.after(bar)
              colAddBar = bar
              input.focus()
            })
            right.append(addColBtn)
          }
          if (editor) {
            // Use a span[role=button] so BlinknoteController's `.blinknote-diagram button`
            // guard does not swallow mousedown, letting the click reveal the raw fence.
            const editBtn = el('span', 'bnkb-edit-md')
            editBtn.setAttribute('role', 'button')
            editBtn.tabIndex = 0
            editBtn.dataset.bnkbEditMd = '1'
            editBtn.append(svgIcon('code', 12, 2), el('span', '', 'Edit Markdown'))
            editBtn.addEventListener('keydown', (ev) => {
              if (ev.key === 'Enter' || ev.key === ' ') {
                ev.preventDefault()
                const lineEl = host.closest('.blinknote-line')
                const line = lineEl ? Number(lineEl.dataset.line) : NaN
                const noteId = ctx.vault.getActiveNoteId()
                if (noteId && Number.isFinite(line)) void ctx.vault.openNote(noteId, { line, col: 0 })
              }
            })
            right.append(editBtn)
          }
          top.append(right)
          inner.append(top)
        }

        const scroller = el('div', 'bnkb-board')
        scroller.setAttribute('role', 'region')
        scroller.setAttribute('aria-label', board.title ? board.title + ' board' : 'Kanban board')

        board.columns.forEach((column, colIdx) => {
          const colEl = el('section', 'bnkb-col')
          const head = el('div', 'bnkb-col-head')
          head.append(el('h3', 'bnkb-col-title', column.title || 'Column'))
          const count = el('span', 'bnkb-count', column.limit ? column.cards.length + '/' + column.limit : String(column.cards.length))
          if (column.limit && column.cards.length > column.limit) count.dataset.state = 'over'
          head.append(count)
          colEl.append(head)

          const list = el('ul', 'bnkb-cards')
          if (!column.cards.length) {
            list.append(el('li', 'bnkb-col-empty', 'No cards'))
          }

          column.cards.forEach((card, cardIdx) => {
            const li = el('li', 'bnkb-card' + (card.done ? ' is-done' : ''))
            if (writable) {
              li.draggable = true
              li.addEventListener('dragstart', (e) => {
                dragSrc = { colIdx, cardIdx }
                li.classList.add('is-dragging')
                if (e.dataTransfer) {
                  e.dataTransfer.effectAllowed = 'move'
                  e.dataTransfer.setData('text/plain', card.text)
                }
              })
              li.addEventListener('dragend', () => {
                dragSrc = null
                dropTarget = null
                li.classList.remove('is-dragging')
                clearDropIndicators(root)
              })
              li.addEventListener('dragover', (e) => {
                if (!dragSrc) return
                e.preventDefault()
                e.stopPropagation()
                const rect = li.getBoundingClientRect()
                const after = e.clientY > rect.top + rect.height / 2
                clearDropIndicators(root)
                li.classList.add(after ? 'is-drop-after' : 'is-drop-before')
                dropTarget = { colIdx, cardIdx: after ? cardIdx + 1 : cardIdx }
              })
              li.addEventListener('drop', (e) => {
                if (!dragSrc || !dropTarget) return
                e.preventDefault()
                e.stopPropagation()
                const src = dragSrc
                const dst = dropTarget
                dragSrc = null
                dropTarget = null
                clearDropIndicators(root)
                void moveCard(src.colIdx, src.cardIdx, dst.colIdx, dst.cardIdx)
              })
            }

            const row = el('div', 'bnkb-card-row')
            if (card.task) {
              const box = writable ? el('button', 'bnkb-check') : el('span', 'bnkb-check')
              if (writable) {
                box.type = 'button'
                box.setAttribute('role', 'checkbox')
                box.setAttribute('aria-checked', String(card.done))
                box.setAttribute('aria-label', (card.done ? 'Reopen ' : 'Complete ') + card.text)
                box.addEventListener('click', (e) => {
                  e.stopPropagation()
                  void toggleLineCheck(card.startLine)
                })
              }
              box.dataset.done = String(card.done)
              box.appendChild(svgIcon('check', 10, 2.5))
              row.append(box)
            }

            const body = el('div', 'bnkb-card-body')
            const textEl = el('div', 'bnkb-card-text')
            const chips = { tags: [], dues: [] }
            renderInline(textEl, tokenize(card.text), chips, card.done, editor)

            const openInlineEdit = () => {
              if (!writable) return
              const input = el('input', 'bnkb-inline-input')
              input.type = 'text'
              input.value = card.text
              const finish = (save) => {
                if (save && input.value.trim() && input.value.trim() !== card.text) {
                  void editCardText(colIdx, cardIdx, input.value)
                } else {
                  buildUI()
                }
              }
              input.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') { e.preventDefault(); finish(true) }
                else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false) }
              })
              input.addEventListener('blur', () => finish(true))
              textEl.replaceChildren(input)
              input.focus()
              input.select()
            }
            if (writable) {
              textEl.addEventListener('dblclick', (e) => {
                if (e.target && e.target.closest && e.target.closest('.bnkb-link')) return
                e.stopPropagation()
                openInlineEdit()
              })
            }
            body.append(textEl)

            const subTasks = card.subs.filter((s) => s.task)
            const subDone = subTasks.filter((s) => s.done).length
            if (chips.dues.length || chips.tags.length || subTasks.length) {
              const meta = el('div', 'bnkb-meta')
              for (const day of chips.dues) {
                const info = dueInfo(day, card.done)
                const chip = el('span', 'bnkb-chip bnkb-due', info.label)
                chip.dataset.state = info.state
                meta.append(chip)
              }
              for (const tag of chips.tags) meta.append(el('span', 'bnkb-chip bnkb-tag', '#' + tag))
              if (subTasks.length) {
                const prog = el('span', 'bnkb-chip bnkb-progress', subDone + '/' + subTasks.length)
                if (subDone === subTasks.length) prog.dataset.state = 'complete'
                meta.append(prog)
              }
              body.append(meta)
            }

            if (card.subs.length) {
              const subs = el('ul', 'bnkb-subs')
              for (const sub of card.subs) {
                const subLi = el('li', 'bnkb-sub' + (sub.done ? ' is-done' : '') + (sub.task ? '' : ' is-note'))
                if (sub.task) {
                  const subBox = writable ? el('button', 'bnkb-check') : el('span', 'bnkb-check')
                  if (writable) {
                    subBox.type = 'button'
                    subBox.setAttribute('role', 'checkbox')
                    subBox.setAttribute('aria-checked', String(sub.done))
                    subBox.addEventListener('click', (e) => {
                      e.stopPropagation()
                      void toggleLineCheck(sub.line)
                    })
                  }
                  subBox.dataset.done = String(sub.done)
                  subBox.appendChild(svgIcon('check', 9, 2.5))
                  subLi.append(subBox)
                }
                const subText = el('span', 'bnkb-sub-text')
                renderInline(subText, tokenize(sub.text), null, sub.done, editor)
                subLi.append(subText)
                subs.append(subLi)
              }
              body.append(subs)
            }

            row.append(body)

            if (writable) {
              const more = el('button', 'bnkb-card-more')
              more.type = 'button'
              more.title = 'Card actions'
              more.setAttribute('aria-label', 'Card actions')
              more.appendChild(svgIcon('more', 14, 2.2))
              more.addEventListener('click', (e) => {
                e.stopPropagation()
                if (openMenuCard === li) { closeMenu(); return }
                closeMenu()
                const menu = el('div', 'bnkb-menu')
                menu.setAttribute('role', 'menu')
                const editOpt = el('button', '', 'Edit text')
                editOpt.type = 'button'
                editOpt.addEventListener('click', () => { closeMenu(); openInlineEdit() })
                menu.append(editOpt)

                if (board.columns.length > 1) {
                  menu.append(el('div', 'bnkb-menu-sep'), el('div', 'bnkb-menu-label', 'Move to'))
                  board.columns.forEach((targetCol, targetIdx) => {
                    if (targetIdx === colIdx) return
                    const mv = el('button', '', targetCol.title || 'Column ' + (targetIdx + 1))
                    mv.type = 'button'
                    mv.addEventListener('click', () => {
                      closeMenu()
                      void moveCard(colIdx, cardIdx, targetIdx, targetCol.cards.length)
                    })
                    menu.append(mv)
                  })
                }
                menu.append(el('div', 'bnkb-menu-sep'))
                const del = el('button', 'is-danger', 'Delete card')
                del.type = 'button'
                del.addEventListener('click', () => { closeMenu(); void deleteCard(colIdx, cardIdx) })
                menu.append(del)

                document.body.appendChild(menu)
                const r = more.getBoundingClientRect()
                const vw = window.innerWidth || document.documentElement.clientWidth || 0
                const vh = window.innerHeight || document.documentElement.clientHeight || 0
                const mw = menu.offsetWidth || 160
                const mh = menu.offsetHeight || 160
                let left = Math.round(r.right - mw)
                if (left + mw > vw - 8) left = vw - 8 - mw
                if (left < 8) left = 8
                menu.style.left = left + 'px'
                menu.style.top = (r.bottom + mh + 8 > vh && r.top > mh + 8 ? Math.max(8, Math.round(r.top - mh - 4)) : Math.max(8, Math.round(r.bottom + 4))) + 'px'

                openMenu = menu
                openMenuCard = li
                li.classList.add('is-menu-open')
                document.addEventListener('pointerdown', onMenuOutside, true)
                document.addEventListener('keydown', onMenuEsc, true)
                window.addEventListener('resize', closeMenu)
              })
              row.append(more)
            }

            li.append(row)
            list.append(li)
          })

          // Column-level dragover/drop (handles dropping into empty columns or below last card)
          if (writable) {
            colEl.addEventListener('dragover', (e) => {
              if (!dragSrc) return
              e.preventDefault()
              clearDropIndicators(root)
              colEl.classList.add('is-drop-over')
              dropTarget = { colIdx, cardIdx: column.cards.length }
            })
            colEl.addEventListener('drop', (e) => {
              if (!dragSrc) return
              e.preventDefault()
              const src = dragSrc
              const dst = dropTarget || { colIdx, cardIdx: column.cards.length }
              dragSrc = null
              dropTarget = null
              clearDropIndicators(root)
              void moveCard(src.colIdx, src.cardIdx, dst.colIdx, dst.cardIdx)
            })
          }

          colEl.append(list)

          // Minimal "+" icon trigger at the bottom of each column
          if (writable) {
            const addBtn = el('button', 'bnkb-add-trigger')
            addBtn.type = 'button'
            addBtn.title = 'Add card'
            addBtn.setAttribute('aria-label', 'Add card')
            addBtn.append(svgIcon('plus', 14, 2))
            addBtn.addEventListener('click', (e) => {
              e.stopPropagation()
              const form = el('form', 'bnkb-inline-form')
              const input = el('input', 'bnkb-inline-input')
              input.type = 'text'
              input.placeholder = 'Card title (#tag @YYYY-MM-DD)'
              const acts = el('div', 'bnkb-inline-actions')
              const saveBtn = el('button', 'bnkb-btn-pri', 'Add')
              saveBtn.type = 'submit'
              const cancelBtn = el('button', 'bnkb-btn-sec', 'Cancel')
              cancelBtn.type = 'button'
              cancelBtn.addEventListener('click', () => { form.replaceWith(addBtn) })
              acts.append(saveBtn, cancelBtn)
              form.append(input, acts)
              input.addEventListener('keydown', (ev) => {
                if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); form.replaceWith(addBtn) }
              })
              form.addEventListener('submit', async (ev) => {
                ev.preventDefault()
                const val = input.value.trim()
                if (!val) return
                saveBtn.disabled = true
                const ok = await addCardToColumn(colIdx, val)
                if (!ok) saveBtn.disabled = false
              })
              addBtn.replaceWith(form)
              input.focus()
            })
            colEl.append(addBtn)
          }

          scroller.append(colEl)
        })

        inner.append(scroller)
        root.append(inner)
      }

      buildUI()
      host.replaceChildren(root)

      // Full-width canvas breakout
      const fitFullWidth = () => {
        const container = host.closest('.blinknote-canvas-scroll') || host.closest('.blinknote-preview')
        if (!container || !host.isConnected) {
          root.style.width = ''
          root.style.marginLeft = ''
          return
        }
        const cr = container.getBoundingClientRect()
        const hr = host.getBoundingClientRect()
        if (cr.width <= 0 || hr.width <= 0) return
        const pad = cr.width <= 600 ? 12 : 28
        const targetW = Math.max(hr.width, Math.round(cr.width - pad * 2))
        if (targetW <= hr.width + 2) {
          root.style.width = ''
          root.style.marginLeft = ''
          return
        }
        root.style.width = targetW + 'px'
        root.style.marginLeft = Math.round(cr.left + pad - hr.left) + 'px'
      }
      const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(fitFullWidth) : null
      const scrollHost = host.closest('.blinknote-canvas-scroll') || host.closest('.blinknote-preview')
      if (ro && scrollHost) ro.observe(scrollHost)
      if (ro) ro.observe(host)
      window.addEventListener('resize', fitFullWidth)
      requestAnimationFrame(fitFullWidth)

      // Keep board interactions (drag, checkboxes, inputs, menus) from triggering
      // the editor's raw-fence reveal, while letting "Edit Markdown" bubble through.
      const onPress = (e) => {
        const t = e.target
        if (t && t.closest && t.closest('[data-bnkb-edit-md]')) return
        if (writable || (t && t.closest && t.closest('.bnkb-link'))) {
          e.stopPropagation()
        }
      }
      const onClick = (e) => {
        const link = e.target && e.target.closest && e.target.closest('.bnkb-link')
        if (!link) return
        e.preventDefault()
        e.stopPropagation()
        const target = link.dataset.bnkbTarget
        if (target) {
          Promise.resolve()
            .then(() => ctx.vault.openOrCreateByTitle(target))
            .catch(() => ctx.toast('Couldn\u2019t open \u201c' + target + '\u201d'))
        }
      }
      root.addEventListener('mousedown', onPress)
      root.addEventListener('pointerdown', onPress)
      root.addEventListener('pointerup', onPress)
      root.addEventListener('click', onClick)

      return () => {
        closeMenu()
        if (ro) ro.disconnect()
        window.removeEventListener('resize', fitFullWidth)
        root.removeEventListener('mousedown', onPress)
        root.removeEventListener('pointerdown', onPress)
        root.removeEventListener('pointerup', onPress)
        root.removeEventListener('click', onClick)
        root.remove()
      }
    })

    ctx.registerCommand({
      id: 'community.kanban.insert',
      title: 'Kanban board',
      description: 'Columns of cards from a Markdown list',
      slashTrigger: 'kanban',
      keywords: ['board', 'columns', 'cards', 'tasks', 'trello', 'project'],
      hint: '```kanban',
      execute(editorCtx) {
        const due = new Date()
        due.setDate(due.getDate() + 7)
        const lines = [
          '```kanban',
          '## To do',
          '- [ ] ',
          '- [ ] Tagged card with a due date #tag @' + localDate(due),
          '',
          '## Doing',
          '',
          '## Done',
          '- [x] Create a board',
          '```',
        ]
        let prefix = ''
        let suffix = ''
        try {
          const text = ctx.editor.getText()
          const cursor = ctx.editor.getCursor()
          const all = text.split('\n')
          const line = all[cursor.line] || ''
          const before = line.slice(0, cursor.col)
          const after = line.slice(cursor.col)
          if (before.trim()) prefix = '\n\n'
          else if (cursor.line > 0 && (all[cursor.line - 1] || '').trim()) prefix = '\n'
          if (after.trim()) suffix = '\n\n'
          else if (cursor.line + 1 >= all.length) suffix = '\n'
        } catch (err) {
          // Fall back to a plain insert.
        }
        const body = lines.join('\n')
        const leading = prefix.split('\n').length - 1
        editorCtx.insertBlockText(prefix + body + suffix, leading + 2, 6)
      },
    })
  },
}
