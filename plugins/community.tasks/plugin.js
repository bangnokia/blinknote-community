// Tasks Inbox for Blink Note.
// Scans every - [ ] / - [x] checkbox across your vault into one calm Tasks page
// with Today progress, Overdue "Move all to Today", one-click completion + Undo,
// inline reschedule (Today / Tomorrow / Clear), Quick Add, rich inline text,
// Date/Note grouping, #tag filters, keyboard shortcuts, and ```tasks blocks.

const ID = 'community.tasks'
const VIEW = 'tasks'
const DAY_MS = 86400000
const SVG_NS = 'http://www.w3.org/2000/svg'
const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const TASK_RE = /^([ \t]*)[-*+]\s+\[([ xX])\]\s+(.*)$/
const FENCE_RE = /^[ \t]*(`{3,}|~{3,})/
const DUE_RE = /(?:^|\s)(?:@|due:|📅\s*)(\d{4}-\d{2}-\d{2})(?=\s|$)/i
const DONE_RE = /(?:^|\s)✅\s*(\d{4}-\d{2}-\d{2})(?=\s|$)/
const TAG_RE = /(?:^|\s)(#[\p{L}\p{N}_/-]+)(?=\s|$|[.,;:!?])/gu
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']

const pad = (n) => (n < 10 ? '0' : '') + n
const makeDate = (y, m, d) => new Date(y, m, d, 12)
const todayDate = () => {
  const n = new Date()
  return makeDate(n.getFullYear(), n.getMonth(), n.getDate())
}
const keyOf = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
const addDays = (d, n) => makeDate(d.getFullYear(), d.getMonth(), d.getDate() + n)
const isValidDateKey = (s) => {
  const m = DAY_RE.exec(s)
  if (!m) return false
  const y = +m[1], mo = +m[2] - 1, d = +m[3]
  const dt = makeDate(y, mo, d)
  return dt.getFullYear() === y && dt.getMonth() === mo && dt.getDate() === d
}
const parseDateKey = (s) => {
  const m = DAY_RE.exec(s)
  return m ? makeDate(+m[1], +m[2] - 1, +m[3]) : null
}
const dayDiff = (fromKey, toKey) => {
  const a = parseDateKey(fromKey)
  const b = parseDateKey(toKey)
  if (!a || !b) return 0
  return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / DAY_MS)
}
const formatDue = (due, todayKey) => {
  if (!due) return ''
  const diff = dayDiff(todayKey, due)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Tomorrow'
  if (diff === -1) return 'Yesterday'
  const d = parseDateKey(due)
  if (!d) return due
  try {
    const opts = d.getFullYear() === new Date().getFullYear()
      ? { month: 'short', day: 'numeric' }
      : { month: 'short', day: 'numeric', year: 'numeric' }
    return d.toLocaleDateString(undefined, opts)
  } catch (e) {
    return due
  }
}
const formatTodayHeading = () => {
  try {
    return todayDate().toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })
  } catch (e) {
    return keyOf(todayDate())
  }
}

const isApple = () => {
  try { return /Mac|iPhone|iPad/.test(navigator.platform || '') } catch (e) { return false }
}
const SHORTCUT_LABEL = isApple() ? 'Option+Shift+T' : 'Alt+Shift+T'

function el(tag, cls, text) {
  const node = document.createElement(tag)
  if (cls) node.className = cls
  if (text !== undefined && text !== null) node.textContent = text
  return node
}

const ICON_PATHS = {
  check: ['M5 13l4 4L19 7'],
  plus: ['M12 5v14', 'M5 12h14'],
  x: ['M18 6L6 18', 'M6 6l12 12'],
}

function svgIcon(name, size, strokeWidth) {
  const s = document.createElementNS(SVG_NS, 'svg')
  s.setAttribute('viewBox', '0 0 24 24')
  s.setAttribute('width', String(size || 13))
  s.setAttribute('height', String(size || 13))
  s.setAttribute('fill', 'none')
  s.setAttribute('stroke', 'currentColor')
  s.setAttribute('stroke-width', String(strokeWidth || 1.9))
  s.setAttribute('stroke-linecap', 'round')
  s.setAttribute('stroke-linejoin', 'round')
  s.setAttribute('aria-hidden', 'true')
  s.setAttribute('focusable', 'false')
  const paths = ICON_PATHS[name] || []
  for (let i = 0; i < paths.length; i++) {
    const p = document.createElementNS(SVG_NS, 'path')
    p.setAttribute('d', paths[i])
    s.appendChild(p)
  }
  return s
}

// Mask inline `code` spans with same-length spaces so metadata regexes never touch code literals.
function maskCode(text) {
  return text.replace(/`[^`]*`/g, (m) => ' '.repeat(m.length))
}

function spliceRanges(text, ranges) {
  if (!ranges.length) return text
  ranges.sort((a, b) => a[0] - b[0])
  let out = ''
  let pos = 0
  for (let i = 0; i < ranges.length; i++) {
    const [start, end] = ranges[i]
    if (start < pos) continue
    out += text.slice(pos, start)
    pos = end
  }
  out += text.slice(pos)
  return out.replace(/\s{2,}/g, ' ').trim()
}

// Safely renders inline **bold**, `code`, [[Wiki Link]], and [label](url) without innerHTML.
function appendInlineText(target, text) {
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\[\[[^\]]+\]\]|\[[^\]]+\]\([^)]+\))/g
  let last = 0
  let m
  while ((m = re.exec(text))) {
    if (m.index > last) target.appendChild(document.createTextNode(text.slice(last, m.index)))
    const tok = m[0]
    if (tok.startsWith('**')) {
      target.appendChild(el('strong', 'bt-bold', tok.slice(2, -2)))
    } else if (tok.startsWith('`')) {
      target.appendChild(el('code', 'bt-code', tok.slice(1, -1)))
    } else if (tok.startsWith('[[')) {
      const inner = tok.slice(2, -2)
      const pipe = inner.indexOf('|')
      target.appendChild(el('span', 'bt-wiki', pipe >= 0 ? inner.slice(pipe + 1) : inner))
    } else if (tok.startsWith('[')) {
      const end = tok.indexOf('](')
      target.appendChild(el('span', 'bt-wiki', end > 1 ? tok.slice(1, end) : tok))
    }
    last = re.lastIndex
  }
  if (last < text.length) target.appendChild(document.createTextNode(text.slice(last)))
}

function expandQuickDates(raw) {
  const today = todayDate()
  return raw.replace(/(^|\s)@(today|tomorrow|nextweek|sun|mon|tue|wed|thu|fri|sat)(?=\s|$)/gi, (_, lead, word) => {
    const w = word.toLowerCase()
    if (w === 'today') return lead + '@' + keyOf(today)
    if (w === 'tomorrow') return lead + '@' + keyOf(addDays(today, 1))
    if (w === 'nextweek') return lead + '@' + keyOf(addDays(today, 7))
    const target = WEEKDAYS.indexOf(w)
    const cur = today.getDay()
    let delta = (target - cur + 7) % 7
    if (delta === 0) delta = 7
    return lead + '@' + keyOf(addDays(today, delta))
  })
}

// Rewrites only the due-date token outside inline code spans.
function rewriteDueOnLine(line, newDue) {
  const masked = maskCode(line)
  const dm = DUE_RE.exec(masked)
  let base = line
  if (dm && isValidDateKey(dm[1])) {
    base = (line.slice(0, dm.index) + line.slice(dm.index + dm[0].length)).replace(/\s+$/, '')
  }
  return newDue ? base.replace(/\s+$/, '') + ' @' + newDue : base
}

function toggleCompletionOnLine(line, nextDone, todayKey) {
  let out = line.replace(/^([ \t]*[-*+]\s+\[)([ xX])(\])/, '$1' + (nextDone ? 'x' : ' ') + '$3')
  const masked = maskCode(out)
  const dm = DONE_RE.exec(masked)
  if (dm) {
    out = (out.slice(0, dm.index) + out.slice(dm.index + dm[0].length)).replace(/\s+$/, '')
  }
  if (nextDone) out = out.replace(/\s+$/, '') + ' ✅ ' + todayKey
  return out
}

// Finds the exact line index closest to expectedLine, refusing ambiguous ties.
function findClosestLine(lines, rawLine, expectedLine) {
  if (expectedLine >= 0 && expectedLine < lines.length && lines[expectedLine] === rawLine) return expectedLine
  let best = -1
  let bestDist = Infinity
  let tied = false
  for (let i = 0; i < lines.length; i++) {
    if (lines[i] !== rawLine) continue
    const d = Math.abs(i - expectedLine)
    if (d < bestDist) {
      best = i
      bestDist = d
      tied = false
    } else if (d === bestDist) {
      tied = true
    }
  }
  return tied ? -1 : best
}

function parseTasksFromMarkdown(note, text) {
  if (!text) return []
  const lines = text.split(/\r?\n/)
  const out = []
  let fence = null
  const noteDate = isValidDateKey((note.title || '').trim()) ? note.title.trim() : ''

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const fm = FENCE_RE.exec(line)
    if (fm) {
      const marker = fm[1]
      if (!fence) fence = { ch: marker[0], len: marker.length }
      else if (marker[0] === fence.ch && marker.length >= fence.len && line.trim().length === marker.length) fence = null
      continue
    }
    if (fence) continue

    const m = TASK_RE.exec(line)
    if (!m) continue
    const rawBody = m[3].trim()
    if (!rawBody) continue

    const masked = maskCode(rawBody)
    const strip = []

    let due = ''
    const dm = DUE_RE.exec(masked)
    if (dm && isValidDateKey(dm[1])) {
      due = dm[1]
      strip.push([dm.index, dm.index + dm[0].length])
    }

    let doneDate = ''
    const dnm = DONE_RE.exec(masked)
    if (dnm && isValidDateKey(dnm[1])) {
      doneDate = dnm[1]
      strip.push([dnm.index, dnm.index + dnm[0].length])
    }

    let priority = 0
    const p3 = /(?:^|\s)(?:!!!|🔺)(?=\s|$)/.exec(masked)
    const p2 = !p3 ? /(?:^|\s)(?:!!|⏫)(?=\s|$)/.exec(masked) : null
    if (p3) {
      priority = 3
      strip.push([p3.index, p3.index + p3[0].length])
    } else if (p2) {
      priority = 2
      strip.push([p2.index, p2.index + p2[0].length])
    }

    const tags = []
    const tagSet = new Set()
    TAG_RE.lastIndex = 0
    let tm
    while ((tm = TAG_RE.exec(masked))) {
      const t = tm[1].toLowerCase()
      if (!tagSet.has(t)) {
        tagSet.add(t)
        tags.push(t)
      }
      const tagStart = tm.index + tm[0].indexOf(tm[1])
      strip.push([tm.index, tagStart + tm[1].length])
    }

    const stripped = spliceRanges(rawBody, strip).replace(/^[,;:\s]+|[,;:\s]+$/g, '').trim()
    const label = stripped || rawBody
    const plain = label
      .replace(/\[\[([^|\]]+)\|([^\]]+)\]\]/g, '$2')
      .replace(/\[\[([^\]]+)\]\]/g, '$1')
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/`([^`]+)`/g, '$1')

    out.push({
      id: note.id + ':' + i,
      noteId: note.id,
      noteTitle: note.title || 'Untitled',
      noteUpdatedAt: note.updatedAt || 0,
      noteDate,
      line: i,
      rawLine: line,
      done: m[2] !== ' ',
      doneDate,
      indent: m[1].replace(/\t/g, '  ').length,
      label,
      plain,
      due,
      priority,
      tags,
    })
  }
  return out
}

const CSS = `
.bt-pill{appearance:none;-webkit-appearance:none;display:inline-flex;align-items:center;gap:5px;height:22px;margin:0 8px 0 0;padding:0 7px;border:0;border-radius:var(--blinknote-radius-pill);background:transparent;color:var(--blinknote-text-muted);font-family:var(--blinknote-font-ui);font-size:var(--blinknote-text-sm);font-weight:400;font-variant-numeric:tabular-nums;white-space:nowrap;cursor:pointer;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;transition:background-color var(--blinknote-dur-fast) ease,color var(--blinknote-dur-fast) ease}.bt-pill:hover,.bt-pill:focus-visible{background:var(--blinknote-item-hover);color:var(--blinknote-text);outline:none}.bt-pill:focus-visible{outline:2px solid var(--blinknote-accent);outline-offset:1px}.bt-pill-dot{width:6px;height:6px;border-radius:var(--blinknote-radius-pill);background:var(--blinknote-danger);flex-shrink:0}.bt-pill-dot[hidden]{display:none}.bt{position:relative;color:var(--blinknote-text);font-family:var(--blinknote-font-ui);font-size:var(--blinknote-text-base);line-height:1.45;padding-bottom:56px}.bt *,.bt *::before,.bt *::after,.bt-block *,.bt-block *::before,.bt-block *::after{box-sizing:border-box}.bt button,.bt-block button{appearance:none;-webkit-appearance:none;margin:0;font-family:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}.bt button:focus-visible,.bt input:focus-visible,.bt select:focus-visible,.bt-block button:focus-visible{outline:2px solid var(--blinknote-accent);outline-offset:1px}.bt-summary{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px;padding:0 2px}.bt-summary[hidden]{display:none}.bt-summary-date{font-size:var(--blinknote-text-sm);font-weight:500;color:var(--blinknote-text-secondary)}.bt-summary-prog{display:flex;align-items:center;gap:8px;font-size:var(--blinknote-text-xs);color:var(--blinknote-text-muted);font-variant-numeric:tabular-nums}.bt-prog-track{width:72px;height:5px;border-radius:var(--blinknote-radius-pill);background:var(--blinknote-border);overflow:hidden}.bt-prog-fill{height:100%;border-radius:var(--blinknote-radius-pill);background:var(--blinknote-accent);transition:width 220ms ease,background-color var(--blinknote-dur-fast) ease}.bt-prog-fill.bt-prog-done{background:var(--blinknote-success)}.bt-add{border:1px solid var(--blinknote-border);border-radius:var(--blinknote-radius-lg);background:var(--blinknote-surface-elevated);padding:10px 14px 10px 12px;margin-bottom:16px;box-shadow:var(--blinknote-shadow-xs);transition:border-color var(--blinknote-dur-fast) ease,box-shadow var(--blinknote-dur-fast) ease}.bt-add:focus-within{border-color:var(--blinknote-border-strong);box-shadow:var(--blinknote-shadow-sm)}.bt-add-top{display:flex;align-items:center;gap:8px}.bt-add-icon{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;color:var(--blinknote-text-faint);flex-shrink:0}.bt-add:focus-within .bt-add-icon{color:var(--blinknote-accent)}.bt-add-input{flex:1;min-width:0;height:34px;border:0;padding:0;background:transparent;color:var(--blinknote-text);font-family:inherit;font-size:var(--blinknote-text-md)}.bt-add-input::placeholder{color:var(--blinknote-text-faint)}.bt-add-input:focus{outline:none}.bt-add-btn{min-height:30px;padding:0 14px;border:1px solid var(--blinknote-accent);border-radius:var(--blinknote-radius-pill);background:var(--blinknote-accent);color:var(--blinknote-on-accent);font-size:var(--blinknote-text-sm);font-weight:500;white-space:nowrap}.bt-add-btn:hover{background:var(--blinknote-accent-hover);border-color:var(--blinknote-accent-hover)}.bt-add-btn:disabled{opacity:0.4;cursor:default}.bt-add-bar{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-top:8px;padding-top:8px;border-top:1px solid var(--blinknote-border-soft)}.bt-add-chips{display:flex;align-items:center;flex-wrap:wrap;gap:5px}.bt-chip{padding:3px 10px;border:1px solid var(--blinknote-border);border-radius:var(--blinknote-radius-pill);background:transparent;color:var(--blinknote-text-secondary);font-size:var(--blinknote-text-xs);font-weight:500;white-space:nowrap}.bt-chip:hover{background:var(--blinknote-item-hover);color:var(--blinknote-text)}.bt-chip[aria-pressed='true']{border-color:var(--blinknote-accent);background:var(--blinknote-accent-soft);color:var(--blinknote-accent)}.bt-target{height:26px;max-width:180px;padding:0 8px;border:1px solid var(--blinknote-border);border-radius:var(--blinknote-radius-sm);background:var(--blinknote-surface);color:var(--blinknote-text-secondary);font-family:inherit;font-size:var(--blinknote-text-xs);font-weight:500;cursor:pointer}.bt-controls{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;margin-bottom:12px}.bt-seg{display:inline-flex;padding:2px;gap:2px;border:1px solid var(--blinknote-border);border-radius:var(--blinknote-radius-sm);background:var(--blinknote-surface)}.bt-seg button{display:inline-flex;align-items:center;gap:5px;border:0;padding:4px 10px;min-height:28px;border-radius:var(--blinknote-radius-xs);background:transparent;color:var(--blinknote-text-muted);font-size:var(--blinknote-text-sm);font-weight:500;white-space:nowrap}.bt-seg button:hover{color:var(--blinknote-text)}.bt-seg button[aria-selected='true'],.bt-seg button[aria-pressed='true']{background:var(--blinknote-surface-elevated);color:var(--blinknote-text);box-shadow:var(--blinknote-shadow-xs)}.bt-count{font-size:var(--blinknote-text-xs);color:var(--blinknote-text-faint);font-variant-numeric:tabular-nums}.bt-seg button[aria-selected='true'] .bt-count{color:var(--blinknote-text-muted)}.bt-tools{display:flex;align-items:center;gap:8px;flex:1;min-width:200px;justify-content:flex-end}.bt-search{flex:1;max-width:220px;min-width:120px;height:32px;padding:0 10px;border:1px solid var(--blinknote-border);border-radius:var(--blinknote-radius-sm);background:var(--blinknote-surface);color:var(--blinknote-text);font-family:inherit;font-size:var(--blinknote-text-sm)}.bt-search::placeholder{color:var(--blinknote-text-faint)}.bt-search:focus{outline:none;border-color:var(--blinknote-border-strong)}.bt-tags{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px}.bt-tags[hidden]{display:none}.bt-group{margin-bottom:18px}.bt-group:last-child{margin-bottom:0}.bt-group-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;padding:0 2px}.bt-group-left{display:inline-flex;align-items:center;gap:6px;min-width:0}.bt-group-title{margin:0;font-size:var(--blinknote-text-xs);font-weight:600;letter-spacing:0.04em;text-transform:uppercase;color:var(--blinknote-text-muted)}button.bt-group-title{border:0;padding:2px 5px;margin:-2px -5px;border-radius:var(--blinknote-radius-xs);background:transparent;text-transform:none;letter-spacing:0;font-size:var(--blinknote-text-sm);font-weight:600;color:var(--blinknote-text)}button.bt-group-title:hover{background:var(--blinknote-item-hover);color:var(--blinknote-accent)}.bt-group-title.bt-overdue-head{color:var(--blinknote-danger)}.bt-group-count{font-size:var(--blinknote-text-xs);color:var(--blinknote-text-faint);font-variant-numeric:tabular-nums}.bt-bulk-btn{border:0;padding:3px 9px;border-radius:var(--blinknote-radius-pill);background:var(--blinknote-accent-soft);color:var(--blinknote-accent);font-size:var(--blinknote-text-xs);font-weight:500}.bt-bulk-btn:hover{opacity:0.85}.bt-list{border:1px solid var(--blinknote-border);border-radius:var(--blinknote-radius-lg);background:var(--blinknote-surface-elevated);overflow:hidden}.bt-row{display:flex;align-items:flex-start;gap:11px;padding:10px 12px;border-top:1px solid var(--blinknote-border-soft);transition:background-color var(--blinknote-dur-fast) ease}.bt-row:first-child{border-top:0}.bt-row:hover{background:var(--blinknote-item-hover)}.bt-row.bt-sub{padding-left:36px}.bt-row.bt-done .bt-text{color:var(--blinknote-text-muted);text-decoration:line-through}.bt-check{position:relative;display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;margin-top:2px;padding:0;flex-shrink:0;border:1.5px solid var(--blinknote-border-strong);border-radius:var(--blinknote-radius-pill);background:transparent;color:var(--blinknote-on-accent);transition:background-color var(--blinknote-dur-fast) ease,border-color var(--blinknote-dur-fast) ease,transform var(--blinknote-dur-fast) ease}.bt-check::before{content:'';position:absolute;inset:-10px}.bt-check:hover{border-color:var(--blinknote-accent);transform:scale(1.06)}.bt-check:disabled{opacity:0.5;cursor:default}.bt-check.bt-p3{border-color:var(--blinknote-danger);background:var(--blinknote-danger-soft)}.bt-check.bt-p2{border-color:var(--blinknote-warning);background:var(--blinknote-warning-soft)}.bt-check[aria-checked='true']{border-color:var(--blinknote-accent);background:var(--blinknote-accent)}.bt-check svg{opacity:0;transform:scale(0.7);transition:opacity var(--blinknote-dur-fast) ease,transform var(--blinknote-dur-fast) ease}.bt-check[aria-checked='true'] svg{opacity:1;transform:scale(1)}.bt-body{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px}.bt-text{border:0;padding:0;background:transparent;color:var(--blinknote-text);font-size:var(--blinknote-text-base);font-weight:400;text-align:left;line-height:1.45;word-break:break-word}.bt-text:hover{color:var(--blinknote-accent)}.bt-bold{font-weight:600}.bt-code{padding:1px 4px;border-radius:4px;background:var(--blinknote-code-bg);font-family:var(--blinknote-font-mono);font-size:var(--blinknote-text-xs)}.bt-wiki{color:var(--blinknote-accent)}.bt-meta{display:flex;align-items:center;flex-wrap:wrap;gap:5px}.bt-due{display:inline-flex;align-items:center;padding:1px 6px;border-radius:var(--blinknote-radius-xs);background:var(--blinknote-surface);color:var(--blinknote-text-muted);font-size:var(--blinknote-text-xs);font-weight:500;font-variant-numeric:tabular-nums;white-space:nowrap}.bt-due.bt-due-today{background:var(--blinknote-accent-soft);color:var(--blinknote-accent)}.bt-due.bt-due-over{background:var(--blinknote-danger-soft);color:var(--blinknote-danger)}.bt-tag{border:0;padding:1px 6px;border-radius:var(--blinknote-radius-xs);background:var(--blinknote-surface);color:var(--blinknote-text-secondary);font-size:var(--blinknote-text-xs);font-weight:500}.bt-tag:hover{background:var(--blinknote-accent-soft);color:var(--blinknote-accent)}.bt-src{border:0;padding:1px 6px;border-radius:var(--blinknote-radius-xs);background:transparent;color:var(--blinknote-text-muted);font-size:var(--blinknote-text-xs);max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.bt-src:hover{background:var(--blinknote-item-hover);color:var(--blinknote-text)}.bt-row-actions{display:inline-flex;align-items:center;gap:2px;flex-shrink:0;opacity:0;transition:opacity var(--blinknote-dur-fast) ease}.bt-row:hover .bt-row-actions,.bt-row:focus-within .bt-row-actions{opacity:1}.bt-act{display:inline-flex;align-items:center;justify-content:center;height:26px;padding:0 7px;border:0;border-radius:var(--blinknote-radius-xs);background:transparent;color:var(--blinknote-text-muted);font-size:var(--blinknote-text-xs);font-weight:500;white-space:nowrap}.bt-act:hover{background:var(--blinknote-surface);color:var(--blinknote-text)}.bt-undo{position:sticky;bottom:12px;z-index:5;display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:14px;padding:10px 14px;border:1px solid var(--blinknote-border);border-radius:var(--blinknote-radius-md);background:var(--blinknote-surface-elevated);box-shadow:var(--blinknote-shadow-md);font-size:var(--blinknote-text-sm);color:var(--blinknote-text)}.bt-undo[hidden]{display:none}.bt-undo-btn{border:0;padding:4px 12px;border-radius:var(--blinknote-radius-pill);background:var(--blinknote-accent-soft);color:var(--blinknote-accent);font-size:var(--blinknote-text-xs);font-weight:600}.bt-undo-btn:hover{opacity:0.85}.bt-empty{display:flex;flex-direction:column;align-items:center;padding:40px 20px;text-align:center;border:1px dashed var(--blinknote-border);border-radius:var(--blinknote-radius-lg);color:var(--blinknote-text-muted);font-size:var(--blinknote-text-base)}.bt-empty-icon{display:inline-flex;align-items:center;justify-content:center;width:36px;height:36px;margin-bottom:10px;border-radius:var(--blinknote-radius-pill);background:var(--blinknote-success-soft);color:var(--blinknote-success)}.bt-empty-sub{margin:5px 0 0;font-size:var(--blinknote-text-sm);color:var(--blinknote-text-faint)}.bt-hint{margin:16px 0 0;font-size:var(--blinknote-text-xs);color:var(--blinknote-text-faint);text-align:center}.bt-block{border:1px solid var(--blinknote-border);border-radius:var(--blinknote-radius-lg);background:var(--blinknote-surface-elevated);padding:12px 14px;font-family:var(--blinknote-font-ui);font-size:var(--blinknote-text-sm);color:var(--blinknote-text)}.bt-block-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px}.bt-block-title{font-size:var(--blinknote-text-sm);font-weight:600;color:var(--blinknote-text)}.bt-block-more{border:0;padding:2px 6px;margin:-2px -6px;border-radius:var(--blinknote-radius-xs);background:transparent;color:var(--blinknote-text-muted);font-size:var(--blinknote-text-xs);font-weight:500}.bt-block-more:hover{background:var(--blinknote-item-hover);color:var(--blinknote-text)}.bt-block .bt-row{padding:7px 2px}.bt-block .bt-row:hover{background:transparent}@media (max-width:640px){.bt-controls{flex-direction:column;align-items:stretch}.bt-seg{width:100%;justify-content:space-between}.bt-seg button{flex:1;justify-content:center;padding:4px 6px}.bt-tools{justify-content:stretch}.bt-search{max-width:none}}@media (max-width:720px),(pointer:coarse){.bt-pill{min-height:44px;padding:0 10px;margin-right:0}.bt-check{width:22px;height:22px}.bt-row{padding:12px}.bt-row-actions{opacity:1}.bt-act{min-height:36px;padding:0 9px}.bt-chip{min-height:32px;padding:0 12px}}@media (prefers-reduced-motion:reduce){.bt-pill,.bt-check,.bt-check svg,.bt-row,.bt-row-actions,.bt-prog-fill{transition:none}}
`

export default {
  kind: 'plugin',
  id: ID,
  name: 'Tasks Inbox',
  description: 'Gather every - [ ] task across your notes into a calm Tasks page with Today, Upcoming, Quick Add, one-click completion, and /tasks blocks.',
  version: '1.0.0',
  apiVersion: 2,

  activate(ctx) {
    ctx.addStyle(CSS)

    // ---------------------------------------------------------------- cache & scanner

    const noteCache = new Map()
    let allTasks = []
    let scanToken = 0
    let scanTimer = null
    const listeners = new Set()

    const notifyListeners = () => {
      updatePill()
      listeners.forEach((fn) => {
        try { fn() } catch (e) { /* ignore */ }
      })
    }

    const scanVault = async (forceNoteId) => {
      const token = ++scanToken
      const notes = ctx.vault.listNotes()
      const activeId = ctx.vault.getActiveNoteId()
      const seen = new Set()
      const pending = []

      for (let i = 0; i < notes.length; i++) {
        const note = notes[i]
        seen.add(note.id)
        if (note.id === activeId) {
          const text = ctx.editor.getText() || ''
          const cached = noteCache.get(note.id)
          if (cached && cached.text === text && forceNoteId !== note.id) continue
          noteCache.set(note.id, { text, stamp: '', tasks: parseTasksFromMarkdown(note, text) })
        } else {
          const stamp = note.rev + ':' + note.updatedAt + ':' + (note.title || '')
          const cached = noteCache.get(note.id)
          if (cached && cached.stamp === stamp && forceNoteId !== note.id) continue
          pending.push({ note, stamp })
        }
      }

      // Limit concurrency so large vaults (500+ notes) don't flood IndexedDB/disk at once.
      const BATCH = 12
      for (let i = 0; i < pending.length; i += BATCH) {
        if (token !== scanToken) return
        const slice = pending.slice(i, i + BATCH)
        await Promise.all(slice.map(({ note, stamp }) =>
          ctx.vault.readNote(note.id).then((content) => {
            if (token !== scanToken) return
            noteCache.set(note.id, { stamp, tasks: parseTasksFromMarkdown(note, content || '') })
          }).catch(() => {}),
        ))
      }
      if (token !== scanToken) return

      for (const key of noteCache.keys()) {
        if (!seen.has(key)) noteCache.delete(key)
      }

      const next = []
      for (let i = 0; i < notes.length; i++) {
        const entry = noteCache.get(notes[i].id)
        if (entry && entry.tasks.length) {
          for (let j = 0; j < entry.tasks.length; j++) next.push(entry.tasks[j])
        }
      }
      allTasks = next
      notifyListeners()
    }

    const scheduleScan = (forceNoteId, delay) => {
      if (scanTimer) { scanTimer(); scanTimer = null }
      scanTimer = ctx.setTimeout(() => {
        scanTimer = null
        void scanVault(forceNoteId)
      }, delay == null ? 240 : delay)
    }

    // ---------------------------------------------------------------- serialized per-note mutations

    const canWrite = typeof ctx.vault.writeNote === 'function'
    const noteQueues = new Map()
    const busyTasks = new Set()
    let lastUndo = null
    let undoTimer = null

    const enqueueNote = (noteId, fn) => {
      const prev = noteQueues.get(noteId) || Promise.resolve()
      const next = prev.then(fn, fn)
      noteQueues.set(noteId, next)
      next.finally(() => {
        if (noteQueues.get(noteId) === next) noteQueues.delete(noteId)
      })
      return next
    }

    const setUndo = (label, undoFn) => {
      if (undoTimer) { undoTimer(); undoTimer = null }
      lastUndo = { label, undo: undoFn }
      notifyListeners()
      undoTimer = ctx.setTimeout(() => {
        undoTimer = null
        lastUndo = null
        notifyListeners()
      }, 6000)
    }

    const replaceTaskLine = (task, transform) => enqueueNote(task.noteId, async () => {
      if (!canWrite) return { status: 'readonly' }
      const content = await ctx.vault.readNote(task.noteId)
      if (typeof content !== 'string') return { status: 'error' }
      const eol = content.includes('\r\n') ? '\r\n' : '\n'
      const lines = content.split(/\r?\n/)
      const idx = findClosestLine(lines, task.rawLine, task.line)
      if (idx < 0) return { status: 'missing' }
      const prevLine = lines[idx]
      const nextLine = transform(prevLine)
      if (nextLine === prevLine) return { status: 'noop' }
      lines[idx] = nextLine
      const ok = await ctx.vault.writeNote(task.noteId, lines.join(eol))
      if (!ok) return { status: 'failed' }
      noteCache.delete(task.noteId)
      return { status: 'ok', noteId: task.noteId, idx, prevLine, nextLine }
    })

    const restoreLine = (noteId, idx, expectedLine, prevLine) => enqueueNote(noteId, async () => {
      const latest = await ctx.vault.readNote(noteId)
      if (typeof latest !== 'string') return false
      const eol = latest.includes('\r\n') ? '\r\n' : '\n'
      const ls = latest.split(/\r?\n/)
      const pos = findClosestLine(ls, expectedLine, idx)
      if (pos < 0) return false
      ls[pos] = prevLine
      const ok = await ctx.vault.writeNote(noteId, ls.join(eol))
      if (ok) noteCache.delete(noteId)
      return ok
    })

    const toggleTask = async (task) => {
      if (busyTasks.has(task.id)) return
      if (!canWrite) {
        await ctx.vault.openNote(task.noteId, { line: task.line, col: 0 })
        return
      }
      busyTasks.add(task.id)
      try {
        const nextDone = !task.done
        const tk = keyOf(todayDate())
        const res = await replaceTaskLine(task, (line) => toggleCompletionOnLine(line, nextDone, tk))
        if (res.status === 'missing') {
          ctx.toast('Task changed in note — opening note.')
          await ctx.vault.openNote(task.noteId, { line: task.line, col: 0 })
          return
        }
        if (res.status === 'failed' || res.status === 'error') {
          ctx.toast('Could not save task change.')
          await scanVault(task.noteId)
          return
        }
        if (res.status !== 'ok') return
        await scanVault(task.noteId)
        const short = task.plain.length > 36 ? task.plain.slice(0, 36) + '\u2026' : task.plain
        setUndo((nextDone ? 'Completed “' : 'Reopened “') + short + '”', async () => {
          await restoreLine(res.noteId, res.idx, res.nextLine, res.prevLine)
          await scanVault(res.noteId)
        })
      } finally {
        busyTasks.delete(task.id)
      }
    }

    const rescheduleTask = async (task, newDue) => {
      if (busyTasks.has(task.id)) return
      busyTasks.add(task.id)
      try {
        const res = await replaceTaskLine(task, (line) => rewriteDueOnLine(line, newDue))
        if (res.status === 'failed' || res.status === 'error') {
          ctx.toast('Could not save reschedule.')
          return
        }
        if (res.status !== 'ok') return
        await scanVault(task.noteId)
        const tk = keyOf(todayDate())
        const msg = newDue ? 'Moved to ' + formatDue(newDue, tk) : 'Cleared due date'
        setUndo(msg, async () => {
          await restoreLine(res.noteId, res.idx, res.nextLine, res.prevLine)
          await scanVault(res.noteId)
        })
      } finally {
        busyTasks.delete(task.id)
      }
    }

    const moveAllOverdueToToday = async (overdueTasks) => {
      if (!canWrite || !overdueTasks.length) return
      const tk = keyOf(todayDate())
      const byNote = new Map()
      for (let i = 0; i < overdueTasks.length; i++) {
        const t = overdueTasks[i]
        if (!byNote.has(t.noteId)) byNote.set(t.noteId, [])
        byNote.get(t.noteId).push(t)
      }
      const undoRecords = []
      let moved = 0
      for (const [noteId, items] of byNote.entries()) {
        await enqueueNote(noteId, async () => {
          const content = await ctx.vault.readNote(noteId)
          if (typeof content !== 'string') return
          const eol = content.includes('\r\n') ? '\r\n' : '\n'
          const lines = content.split(/\r?\n/)
          const changes = []
          for (let i = 0; i < items.length; i++) {
            const t = items[i]
            const idx = findClosestLine(lines, t.rawLine, t.line)
            if (idx < 0) continue
            const next = rewriteDueOnLine(lines[idx], tk)
            if (next !== lines[idx]) {
              changes.push({ idx, prev: lines[idx], next })
              lines[idx] = next
            }
          }
          if (!changes.length) return
          const ok = await ctx.vault.writeNote(noteId, lines.join(eol))
          if (ok) {
            noteCache.delete(noteId)
            moved += changes.length
            undoRecords.push({ noteId, changes })
          }
        })
      }
      await scanVault()
      if (!moved) {
        ctx.toast('Could not move overdue tasks.')
        return
      }
      setUndo('Moved ' + moved + (moved === 1 ? ' task' : ' tasks') + ' to Today', async () => {
        for (let i = 0; i < undoRecords.length; i++) {
          const rec = undoRecords[i]
          await enqueueNote(rec.noteId, async () => {
            const latest = await ctx.vault.readNote(rec.noteId)
            if (typeof latest !== 'string') return
            const eol = latest.includes('\r\n') ? '\r\n' : '\n'
            const ls = latest.split(/\r?\n/)
            let dirty = false
            for (let j = 0; j < rec.changes.length; j++) {
              const c = rec.changes[j]
              const pos = findClosestLine(ls, c.next, c.idx)
              if (pos >= 0) { ls[pos] = c.prev; dirty = true }
            }
            if (dirty) {
              await ctx.vault.writeNote(rec.noteId, ls.join(eol))
              noteCache.delete(rec.noteId)
            }
          })
        }
        await scanVault()
      })
    }

    const addTask = async (rawText, dueKey, targetMode) => {
      let clean = expandQuickDates(rawText.trim())
      if (!clean) return false
      if (dueKey && !DUE_RE.test(maskCode(clean))) clean += ' @' + dueKey
      const taskLine = '- [ ] ' + clean

      const notes = ctx.vault.listNotes()
      const todayTitle = keyOf(todayDate())
      let targetId = ''
      let createTitle = ''

      if (targetMode === 'active') {
        targetId = ctx.vault.getActiveNoteId() || ''
      } else if (targetMode === 'inbox') {
        const hit = notes.find((n) => (n.title || '').trim().toLowerCase() === 'inbox')
        if (hit) targetId = hit.id
        else createTitle = 'Inbox'
      } else {
        const hit = notes.find((n) => (n.title || '').trim() === todayTitle)
        if (hit) targetId = hit.id
        else createTitle = todayTitle
      }

      if (targetId && canWrite) {
        const ok = await enqueueNote(targetId, async () => {
          const existing = (await ctx.vault.readNote(targetId)) || ''
          const eol = existing.includes('\r\n') ? '\r\n' : '\n'
          const sep = existing.length && !existing.endsWith('\n') ? eol : ''
          const saved = await ctx.vault.writeNote(targetId, existing + sep + taskLine + eol)
          if (saved) noteCache.delete(targetId)
          return saved
        })
        if (ok) {
          ctx.toast('Added task')
          await scanVault(targetId)
          return true
        }
        ctx.toast('Could not save task.')
        return false
      }

      if (createTitle && typeof ctx.vault.createNote === 'function') {
        try {
          const newId = await ctx.vault.createNote(createTitle, '# ' + createTitle + '\n\n' + taskLine + '\n')
          noteCache.delete(newId)
          ctx.toast('Added task to ' + createTitle)
          await scanVault(newId)
          return true
        } catch (e) {
          ctx.toast('Could not create ' + createTitle + ' note.')
          return false
        }
      }

      ctx.toast('Saving tasks requires a newer Blink Note version.')
      return false
    }

    // ---------------------------------------------------------------- filtering & sorting

    const isTodayTask = (t, tk) => !t.done && ((!!t.due && t.due <= tk) || (!t.due && t.noteDate === tk))
    const completedToday = (t, tk) => t.done && (t.doneDate === tk || (!t.doneDate && (t.due === tk || t.noteDate === tk)))
    const isOverdue = (t, tk) => !t.done && !!t.due && t.due < tk
    const isUpcoming = (t, tk) => !t.done && !!t.due && t.due > tk

    const sortTasks = (list, forDone) => {
      return [...list].sort((a, b) => {
        if (forDone) {
          if (a.doneDate !== b.doneDate) return (b.doneDate || '') > (a.doneDate || '') ? 1 : -1
          if (a.noteUpdatedAt !== b.noteUpdatedAt) return b.noteUpdatedAt - a.noteUpdatedAt
          return a.line - b.line
        }
        if (a.done !== b.done) return a.done ? 1 : -1
        if (a.due && b.due && a.due !== b.due) return a.due < b.due ? -1 : 1
        if (a.due && !b.due) return -1
        if (!a.due && b.due) return 1
        if (a.priority !== b.priority) return b.priority - a.priority
        if (a.noteUpdatedAt !== b.noteUpdatedAt) return b.noteUpdatedAt - a.noteUpdatedAt
        return a.line - b.line
      })
    }

    // ---------------------------------------------------------------- statusbar pill

    const pill = el('button', 'bt-pill')
    pill.type = 'button'
    pill.title = 'Open Tasks Inbox (' + SHORTCUT_LABEL + ')'
    pill.setAttribute('aria-label', 'Tasks Inbox')
    const pillDot = el('span', 'bt-pill-dot')
    pillDot.setAttribute('aria-hidden', 'true')
    pillDot.hidden = true
    const pillText = el('span', '', 'Tasks')
    pill.append(svgIcon('check', 12, 2.2), pillDot, pillText)
    pill.addEventListener('click', () => {
      if (typeof ctx.openView === 'function') ctx.openView(VIEW)
    })

    const updatePill = () => {
      const tk = keyOf(todayDate())
      let openCount = 0
      let todayCount = 0
      let overdueCount = 0
      for (let i = 0; i < allTasks.length; i++) {
        const t = allTasks[i]
        if (!t.done) {
          openCount++
          if (isTodayTask(t, tk)) todayCount++
          if (isOverdue(t, tk)) overdueCount++
        }
      }
      pillDot.hidden = overdueCount === 0
      pillText.textContent = todayCount > 0 ? todayCount + ' today' : openCount > 0 ? String(openCount) : 'Tasks'
      pill.title = openCount + ' open, ' + todayCount + ' today' + (overdueCount ? ', ' + overdueCount + ' overdue' : '') + ' (' + SHORTCUT_LABEL + ')'
    }

    ctx.registerStatusItem(pill)

    // ---------------------------------------------------------------- row builder

    const renderTaskRow = (task, options) => {
      const tk = options.todayKey
      const tomorrowKey = options.tomorrowKey
      const row = el('div', 'bt-row' + (task.done ? ' bt-done' : '') + (options.sub ? ' bt-sub' : ''))

      const priCls = !task.done && task.priority === 3 ? ' bt-p3' : !task.done && task.priority === 2 ? ' bt-p2' : ''
      const check = el('button', 'bt-check' + priCls)
      check.type = 'button'
      check.setAttribute('role', 'checkbox')
      check.setAttribute('aria-checked', task.done ? 'true' : 'false')
      check.setAttribute('aria-label', (task.done ? 'Reopen: ' : 'Complete: ') + task.plain)
      check.appendChild(svgIcon('check', 11, 2.5))
      check.addEventListener('click', (e) => {
        e.stopPropagation()
        check.disabled = true
        void toggleTask(task).finally(() => { check.disabled = false })
      })

      const body = el('div', 'bt-body')
      const textBtn = el('button', 'bt-text')
      textBtn.type = 'button'
      appendInlineText(textBtn, task.label)
      textBtn.addEventListener('click', () => {
        void ctx.vault.openNote(task.noteId, { line: task.line, col: 0 })
      })
      body.appendChild(textBtn)

      const hasMeta = task.due || task.tags.length || options.showSource
      if (hasMeta) {
        const meta = el('div', 'bt-meta')
        if (task.due) {
          const over = isOverdue(task, tk)
          const isT = !task.done && task.due === tk
          const cls = 'bt-due' + (over ? ' bt-due-over' : isT ? ' bt-due-today' : '')
          meta.appendChild(el('span', cls, formatDue(task.due, tk)))
        }
        for (let i = 0; i < task.tags.length; i++) {
          const t = task.tags[i]
          const tagBtn = el('button', 'bt-tag', t)
          tagBtn.type = 'button'
          if (options.onTagClick) {
            tagBtn.addEventListener('click', (e) => {
              e.stopPropagation()
              options.onTagClick(t)
            })
          }
          meta.appendChild(tagBtn)
        }
        if (options.showSource) {
          const src = el('button', 'bt-src', task.noteTitle)
          src.type = 'button'
          src.title = 'Open ' + task.noteTitle
          src.addEventListener('click', (e) => {
            e.stopPropagation()
            void ctx.vault.openNote(task.noteId, { line: task.line, col: 0 })
          })
          meta.appendChild(src)
        }
        body.appendChild(meta)
      }

      row.append(check, body)

      if (options.showActions && !task.done && canWrite) {
        const acts = el('div', 'bt-row-actions')
        if (task.due !== tk) {
          const btnToday = el('button', 'bt-act', 'Today')
          btnToday.type = 'button'
          btnToday.title = 'Schedule for Today'
          btnToday.addEventListener('click', (e) => { e.stopPropagation(); void rescheduleTask(task, tk) })
          acts.appendChild(btnToday)
        }
        if (task.due !== tomorrowKey) {
          const btnTmrw = el('button', 'bt-act', 'Tomorrow')
          btnTmrw.type = 'button'
          btnTmrw.title = 'Defer to Tomorrow'
          btnTmrw.addEventListener('click', (e) => { e.stopPropagation(); void rescheduleTask(task, tomorrowKey) })
          acts.appendChild(btnTmrw)
        }
        if (task.due) {
          const btnClr = el('button', 'bt-act')
          btnClr.type = 'button'
          btnClr.title = 'Clear due date'
          btnClr.setAttribute('aria-label', 'Clear due date')
          btnClr.appendChild(svgIcon('x', 12, 2))
          btnClr.addEventListener('click', (e) => { e.stopPropagation(); void rescheduleTask(task, '') })
          acts.appendChild(btnClr)
        }
        row.appendChild(acts)
      }

      return row
    }

    // ---------------------------------------------------------------- full Tasks page

    const loadPrefs = () => {
      try {
        const raw = JSON.parse(ctx.storage.get('prefs') || '{}')
        return {
          tab: ['today', 'upcoming', 'all', 'done'].includes(raw.tab) ? raw.tab : 'today',
          group: raw.group === 'note' ? 'note' : 'date',
          target: ['today', 'inbox', 'active'].includes(raw.target) ? raw.target : 'today',
        }
      } catch (e) {
        return { tab: 'today', group: 'date', target: 'today' }
      }
    }
    const savePrefs = (p) => {
      try { ctx.storage.set('prefs', JSON.stringify(p)) } catch (e) { /* ignore */ }
    }

    let pendingTab = null
    let switchActivePageTab = null

    const openTasksPage = (tab) => {
      if (tab) {
        if (switchActivePageTab) {
          switchActivePageTab(tab)
          return
        }
        pendingTab = tab
      }
      if (typeof ctx.openView === 'function') ctx.openView(VIEW)
    }

    const renderPage = (container) => {
      const prefs = loadPrefs()
      if (pendingTab) {
        prefs.tab = pendingTab
        pendingTab = null
      }
      let activeTag = ''
      let searchQuery = ''
      let manualDue = false
      let quickDue = prefs.tab === 'today' ? 'today' : prefs.tab === 'upcoming' ? 'tomorrow' : ''

      const root = el('div', 'bt')

      // 0. Today progress summary strip
      const summary = el('div', 'bt-summary')
      const summaryDate = el('span', 'bt-summary-date', formatTodayHeading())
      const summaryProg = el('div', 'bt-summary-prog')
      const summaryLabel = el('span')
      const progTrack = el('div', 'bt-prog-track')
      const progFill = el('div', 'bt-prog-fill')
      progTrack.appendChild(progFill)
      summaryProg.append(summaryLabel, progTrack)
      summary.append(summaryDate, summaryProg)

      // 1. Quick Add Composer
      const form = el('form', 'bt-add')
      const addTop = el('div', 'bt-add-top')
      const addIcon = el('span', 'bt-add-icon')
      addIcon.appendChild(svgIcon('plus', 16, 2))
      const addInput = el('input', 'bt-add-input')
      addInput.type = 'text'
      addInput.placeholder = 'Add a task\u2026 (@today, @tomorrow, #tag, !!)'
      addInput.setAttribute('aria-label', 'New task')
      addInput.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          addInput.blur()
        }
      })
      const addBtn = el('button', 'bt-add-btn', 'Add')
      addBtn.type = 'submit'
      addTop.append(addIcon, addInput, addBtn)

      const addBar = el('div', 'bt-add-bar')
      const dueChips = el('div', 'bt-add-chips')
      const dueChoices = [
        { id: 'today', label: 'Today' },
        { id: 'tomorrow', label: 'Tomorrow' },
        { id: 'nextweek', label: 'Next week' },
        { id: '', label: 'No date' },
      ]
      const dueBtns = dueChoices.map((c) => {
        const b = el('button', 'bt-chip', c.label)
        b.type = 'button'
        b.addEventListener('click', () => {
          manualDue = true
          quickDue = c.id
          syncDueChips()
          addInput.focus()
        })
        dueChips.appendChild(b)
        return { b, id: c.id }
      })
      const syncDueChips = () => {
        for (let i = 0; i < dueBtns.length; i++) {
          dueBtns[i].b.setAttribute('aria-pressed', dueBtns[i].id === quickDue ? 'true' : 'false')
        }
      }
      syncDueChips()

      const targetSel = el('select', 'bt-target')
      targetSel.setAttribute('aria-label', 'Save task to')
      const optToday = el('option', '', 'Today\u2019s note')
      optToday.value = 'today'
      const optInbox = el('option', '', 'Inbox')
      optInbox.value = 'inbox'
      const optActive = el('option', '', 'Current note')
      optActive.value = 'active'
      targetSel.append(optToday, optInbox, optActive)
      targetSel.value = prefs.target
      targetSel.addEventListener('change', () => {
        prefs.target = targetSel.value
        savePrefs(prefs)
      })

      const syncActiveOption = () => {
        const activeId = ctx.vault.getActiveNoteId()
        const active = ctx.vault.listNotes().find((n) => n.id === activeId)
        const name = active && active.title ? active.title : 'Current note'
        optActive.textContent = name.length > 22 ? name.slice(0, 22) + '\u2026' : name
      }
      syncActiveOption()

      addBar.append(dueChips, targetSel)
      form.append(addTop, addBar)

      form.addEventListener('submit', async (e) => {
        e.preventDefault()
        const submitted = addInput.value
        const text = submitted.trim()
        if (!text) return
        addBtn.disabled = true
        try {
          const today = todayDate()
          const dueKey = quickDue === 'today'
            ? keyOf(today)
            : quickDue === 'tomorrow'
              ? keyOf(addDays(today, 1))
              : quickDue === 'nextweek'
                ? keyOf(addDays(today, 7))
                : ''
          const ok = await addTask(text, dueKey, prefs.target)
          if (ok && addInput.value === submitted) {
            addInput.value = ''
            addInput.focus()
          }
        } finally {
          addBtn.disabled = false
        }
      })

      // 2. Smart View Tabs + Search + Group toggle
      const controls = el('div', 'bt-controls')
      const tabSeg = el('div', 'bt-seg')
      tabSeg.setAttribute('role', 'tablist')
      const tabDefs = [
        { id: 'today', label: 'Today' },
        { id: 'upcoming', label: 'Upcoming' },
        { id: 'all', label: 'All' },
        { id: 'done', label: 'Done' },
      ]
      const tabButtons = {}
      const tabCounts = {}
      const selectTab = (id) => {
        prefs.tab = id
        savePrefs(prefs)
        if (!manualDue) {
          quickDue = id === 'today' ? 'today' : id === 'upcoming' ? 'tomorrow' : ''
          syncDueChips()
        }
        renderList()
      }
      for (let i = 0; i < tabDefs.length; i++) {
        const d = tabDefs[i]
        const btn = el('button', '')
        btn.type = 'button'
        btn.setAttribute('role', 'tab')
        const cnt = el('span', 'bt-count', '0')
        btn.append(el('span', '', d.label), cnt)
        btn.addEventListener('click', () => selectTab(d.id))
        tabButtons[d.id] = btn
        tabCounts[d.id] = cnt
        tabSeg.appendChild(btn)
      }

      const tools = el('div', 'bt-tools')
      const searchInput = el('input', 'bt-search')
      searchInput.type = 'search'
      searchInput.placeholder = 'Filter tasks\u2026 (/)'
      searchInput.setAttribute('aria-label', 'Filter tasks')
      searchInput.addEventListener('input', () => {
        searchQuery = searchInput.value.trim().toLowerCase()
        renderList()
      })
      searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          if (searchQuery) {
            searchInput.value = ''
            searchQuery = ''
            renderList()
          } else {
            searchInput.blur()
          }
        }
      })

      const groupSeg = el('div', 'bt-seg')
      groupSeg.setAttribute('role', 'group')
      groupSeg.setAttribute('aria-label', 'Group by')
      const gDate = el('button', '', 'Date')
      gDate.type = 'button'
      const gNote = el('button', '', 'Note')
      gNote.type = 'button'
      gDate.addEventListener('click', () => { prefs.group = 'date'; savePrefs(prefs); renderList() })
      gNote.addEventListener('click', () => { prefs.group = 'note'; savePrefs(prefs); renderList() })
      groupSeg.append(gDate, gNote)

      tools.append(searchInput, groupSeg)
      controls.append(tabSeg, tools)

      // 3. Tag filter chips, task list, floating Undo bar
      const tagsBar = el('div', 'bt-tags')
      tagsBar.hidden = true
      const listHost = el('div')
      const undoBar = el('div', 'bt-undo')
      undoBar.hidden = true
      const hint = el('p', 'bt-hint', 'N to add \u00b7 / to filter \u00b7 1\u20134 switch views \u00b7 ' + SHORTCUT_LABEL)

      root.append(summary, form, controls, tagsBar, listHost, hint, undoBar)
      container.appendChild(root)

      const onKey = (e) => {
        if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return
        const t = e.target
        if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return
        if (e.key === 'n' || e.key === 'N') {
          e.preventDefault()
          addInput.focus()
        } else if (e.key === '/') {
          e.preventDefault()
          searchInput.focus()
        } else if (e.key >= '1' && e.key <= '4') {
          e.preventDefault()
          selectTab(tabDefs[Number(e.key) - 1].id)
        }
      }
      document.addEventListener('keydown', onKey)

      const renderList = () => {
        const tk = keyOf(todayDate())
        const tomorrowKey = keyOf(addDays(todayDate(), 1))
        summaryDate.textContent = formatTodayHeading()
        syncActiveOption()

        let todayOpen = 0, todayDone = 0, upN = 0, allN = 0, doneN = 0
        const tagCounts = new Map()
        for (let i = 0; i < allTasks.length; i++) {
          const t = allTasks[i]
          if (t.done) {
            doneN++
            if (completedToday(t, tk)) todayDone++
          } else {
            allN++
            if (isTodayTask(t, tk)) todayOpen++
            if (isUpcoming(t, tk)) upN++
            for (let j = 0; j < t.tags.length; j++) {
              tagCounts.set(t.tags[j], (tagCounts.get(t.tags[j]) || 0) + 1)
            }
          }
        }

        const todayTotal = todayOpen + todayDone
        summary.hidden = prefs.tab !== 'today'
        if (todayTotal > 0) {
          const pct = Math.round((todayDone / todayTotal) * 100)
          summaryLabel.textContent = todayDone + ' of ' + todayTotal + ' done'
          progFill.style.width = pct + '%'
          progFill.classList.toggle('bt-prog-done', todayDone === todayTotal)
          summaryProg.hidden = false
        } else {
          summaryProg.hidden = true
        }

        if (lastUndo) {
          undoBar.hidden = false
          const msg = el('span', '', lastUndo.label)
          const btn = el('button', 'bt-undo-btn', 'Undo')
          btn.type = 'button'
          const fn = lastUndo.undo
          btn.addEventListener('click', async () => {
            lastUndo = null
            if (undoTimer) { undoTimer(); undoTimer = null }
            undoBar.hidden = true
            await fn()
          })
          undoBar.replaceChildren(msg, btn)
        } else {
          undoBar.hidden = true
        }

        tabCounts.today.textContent = String(todayOpen)
        tabCounts.upcoming.textContent = String(upN)
        tabCounts.all.textContent = String(allN)
        tabCounts.done.textContent = String(doneN)

        for (let i = 0; i < tabDefs.length; i++) {
          const id = tabDefs[i].id
          tabButtons[id].setAttribute('aria-selected', prefs.tab === id ? 'true' : 'false')
        }
        gDate.setAttribute('aria-pressed', prefs.group === 'date' ? 'true' : 'false')
        gNote.setAttribute('aria-pressed', prefs.group === 'note' ? 'true' : 'false')

        const sortedTags = Array.from(tagCounts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 12)
        if (activeTag && !tagCounts.has(activeTag)) activeTag = ''
        if (sortedTags.length) {
          tagsBar.hidden = false
          tagsBar.textContent = ''
          const allChip = el('button', 'bt-chip', 'All tags')
          allChip.type = 'button'
          allChip.setAttribute('aria-pressed', activeTag === '' ? 'true' : 'false')
          allChip.addEventListener('click', () => { activeTag = ''; renderList() })
          tagsBar.appendChild(allChip)
          for (let i = 0; i < sortedTags.length; i++) {
            const [tag, count] = sortedTags[i]
            const chip = el('button', 'bt-chip', tag + ' ' + count)
            chip.type = 'button'
            chip.setAttribute('aria-pressed', activeTag === tag ? 'true' : 'false')
            chip.addEventListener('click', () => {
              activeTag = activeTag === tag ? '' : tag
              renderList()
            })
            tagsBar.appendChild(chip)
          }
        } else {
          tagsBar.hidden = true
        }

        const filtered = allTasks.filter((t) => {
          if (prefs.tab === 'today' && !isTodayTask(t, tk)) return false
          if (prefs.tab === 'upcoming' && !isUpcoming(t, tk)) return false
          if (prefs.tab === 'all' && t.done) return false
          if (prefs.tab === 'done' && !t.done) return false
          if (activeTag && t.tags.indexOf(activeTag) < 0) return false
          if (searchQuery) {
            const hay = (t.plain + ' ' + t.noteTitle + ' ' + t.tags.join(' ')).toLowerCase()
            if (hay.indexOf(searchQuery) < 0) return false
          }
          return true
        })

        listHost.textContent = ''
        if (!filtered.length) {
          const empty = el('div', 'bt-empty')
          if (!searchQuery && !activeTag && prefs.tab === 'today') {
            const iconWrap = el('span', 'bt-empty-icon')
            iconWrap.appendChild(svgIcon('check', 18, 2.2))
            empty.appendChild(iconWrap)
          }
          const msg = searchQuery || activeTag
            ? 'No tasks match that filter.'
            : prefs.tab === 'today'
              ? 'All clear for today.'
              : prefs.tab === 'upcoming'
                ? 'No upcoming scheduled tasks.'
                : prefs.tab === 'done'
                  ? 'No completed tasks yet.'
                  : 'No open tasks across your notes.'
          empty.appendChild(el('div', '', msg))
          const subMsg = prefs.tab === 'today' && todayDone > 0 && !searchQuery && !activeTag
            ? 'You finished ' + todayDone + (todayDone === 1 ? ' task' : ' tasks') + ' today.'
            : !searchQuery && !activeTag && prefs.tab !== 'done'
              ? 'Press N to add one above or write - [ ] in any note.'
              : ''
          if (subMsg) empty.appendChild(el('p', 'bt-empty-sub', subMsg))
          listHost.appendChild(empty)
          return
        }

        const sorted = sortTasks(filtered, prefs.tab === 'done')
        const capped = prefs.tab === 'done' ? sorted.slice(0, 100) : sorted
        const groups = []

        if (prefs.group === 'note') {
          const byNote = new Map()
          for (let i = 0; i < capped.length; i++) {
            const t = capped[i]
            let g = byNote.get(t.noteId)
            if (!g) {
              g = { title: t.noteTitle, noteId: t.noteId, items: [] }
              byNote.set(t.noteId, g)
              groups.push(g)
            }
            g.items.push(t)
          }
          // Preserve document line order inside each note so subtasks stay under their parents.
          for (let i = 0; i < groups.length; i++) {
            groups[i].items.sort((a, b) => a.line - b.line)
          }
        } else if (prefs.tab === 'done') {
          groups.push({ title: 'Completed', items: capped })
        } else {
          const buckets = {
            overdue: { title: 'Overdue', overdue: true, items: [] },
            today: { title: 'Today', items: [] },
            tomorrow: { title: 'Tomorrow', items: [] },
            upcoming: { title: 'Upcoming', items: [] },
            anytime: { title: 'Anytime', items: [] },
          }
          for (let i = 0; i < capped.length; i++) {
            const t = capped[i]
            if (isOverdue(t, tk)) buckets.overdue.items.push(t)
            else if (t.due === tk || (!t.due && t.noteDate === tk)) buckets.today.items.push(t)
            else if (t.due === tomorrowKey) buckets.tomorrow.items.push(t)
            else if (t.due && t.due > tomorrowKey) buckets.upcoming.items.push(t)
            else buckets.anytime.items.push(t)
          }
          ;['overdue', 'today', 'tomorrow', 'upcoming', 'anytime'].forEach((k) => {
            if (buckets[k].items.length) groups.push(buckets[k])
          })
        }

        for (let i = 0; i < groups.length; i++) {
          const g = groups[i]
          const sec = el('section', 'bt-group')
          const head = el('div', 'bt-group-head')
          const left = el('div', 'bt-group-left')
          if (g.noteId) {
            const btn = el('button', 'bt-group-title', g.title)
            btn.type = 'button'
            btn.addEventListener('click', () => void ctx.vault.openNote(g.noteId))
            left.appendChild(btn)
          } else {
            left.appendChild(el('h3', 'bt-group-title' + (g.overdue ? ' bt-overdue-head' : ''), g.title))
          }
          left.appendChild(el('span', 'bt-group-count', String(g.items.length)))
          head.appendChild(left)

          if (g.overdue && canWrite) {
            const moveBtn = el('button', 'bt-bulk-btn', 'Move all to Today')
            moveBtn.type = 'button'
            moveBtn.addEventListener('click', () => void moveAllOverdueToToday(g.items))
            head.appendChild(moveBtn)
          }

          const list = el('div', 'bt-list')
          for (let j = 0; j < g.items.length; j++) {
            const item = g.items[j]
            const prevItem = j > 0 ? g.items[j - 1] : null
            const sub = prefs.group === 'note' && item.indent >= 2 && !!prevItem && prevItem.indent < item.indent
            list.appendChild(renderTaskRow(item, {
              todayKey: tk,
              tomorrowKey,
              sub,
              showSource: prefs.group !== 'note',
              showActions: true,
              onTagClick: (tag) => { activeTag = activeTag === tag ? '' : tag; renderList() },
            }))
          }
          sec.append(head, list)
          listHost.appendChild(sec)
        }
      }

      switchActivePageTab = selectTab
      listeners.add(renderList)
      renderList()
      void scanVault()

      return () => {
        if (switchActivePageTab === selectTab) switchActivePageTab = null
        document.removeEventListener('keydown', onKey)
        listeners.delete(renderList)
      }
    }

    if (typeof ctx.registerView === 'function') {
      ctx.registerView({
        id: VIEW,
        title: 'Tasks',
        icon: 'check',
        render: renderPage,
      })
    }

    // ---------------------------------------------------------------- /tasks block renderer

    ctx.registerCodeBlockRenderer('tasks', (host, source) => {
      const cfg = { view: 'all', tag: '', limit: 15 }
      const lines = String(source || '').split(/\r?\n/)
      for (let i = 0; i < lines.length; i++) {
        const m = /^\s*(view|tag|limit)\s*:\s*(.+?)\s*$/i.exec(lines[i])
        if (!m) continue
        const k = m[1].toLowerCase()
        const v = m[2].trim()
        if (k === 'view' && ['today', 'upcoming', 'all', 'done'].includes(v.toLowerCase())) cfg.view = v.toLowerCase()
        else if (k === 'tag') cfg.tag = (v.startsWith('#') ? v : '#' + v).toLowerCase()
        else if (k === 'limit') {
          const n = parseInt(v, 10)
          if (n > 0 && n <= 100) cfg.limit = n
        }
      }

      const wrap = el('div', 'bt-block')
      const head = el('div', 'bt-block-head')
      const titleText = cfg.view === 'today' ? 'Today\u2019s tasks' : cfg.view === 'upcoming' ? 'Upcoming tasks' : cfg.view === 'done' ? 'Completed tasks' : 'Open tasks'
      head.appendChild(el('span', 'bt-block-title', titleText + (cfg.tag ? ' \u00b7 ' + cfg.tag : '')))
      if (typeof ctx.openView === 'function') {
        const openBtn = el('button', 'bt-block-more', 'Open Inbox')
        openBtn.type = 'button'
        openBtn.addEventListener('click', () => openTasksPage(cfg.view))
        head.appendChild(openBtn)
      }
      const list = el('div')
      wrap.append(head, list)
      host.replaceChildren(wrap)

      const paint = () => {
        const tk = keyOf(todayDate())
        const tomorrowKey = keyOf(addDays(todayDate(), 1))
        const matched = sortTasks(allTasks.filter((t) => {
          if (cfg.view === 'today' && !isTodayTask(t, tk)) return false
          if (cfg.view === 'upcoming' && !isUpcoming(t, tk)) return false
          if (cfg.view === 'all' && t.done) return false
          if (cfg.view === 'done' && !t.done) return false
          if (cfg.tag && t.tags.indexOf(cfg.tag) < 0) return false
          return true
        }), cfg.view === 'done').slice(0, cfg.limit)

        list.textContent = ''
        if (!matched.length) {
          list.appendChild(el('p', 'bt-empty-sub', 'No matching tasks.'))
          return
        }
        for (let i = 0; i < matched.length; i++) {
          list.appendChild(renderTaskRow(matched[i], { todayKey: tk, tomorrowKey, showSource: true, showActions: false }))
        }
      }

      listeners.add(paint)
      paint()
      return () => { listeners.delete(paint) }
    })

    // ---------------------------------------------------------------- commands & shortcuts

    ctx.registerCommand({
      id: ID + '.block',
      title: 'Tasks list',
      description: 'Embed a live list of tasks from across your notes',
      slashTrigger: 'tasks',
      keywords: ['tasks', 'todo', 'inbox', 'checkbox'],
      hint: 'Live tasks',
      execute(editorCtx) {
        editorCtx.insertBlockText('```tasks\nview: today\n```\n')
      },
    })

    if (typeof ctx.openView === 'function') {
      ctx.registerShortcut('alt+shift+t', () => openTasksPage())
      ctx.registerActions(() => {
        const tk = keyOf(todayDate())
        let todayN = 0, openN = 0
        for (let i = 0; i < allTasks.length; i++) {
          if (!allTasks[i].done) {
            openN++
            if (isTodayTask(allTasks[i], tk)) todayN++
          }
        }
        return [
          {
            icon: 'check',
            title: 'Open Tasks Inbox',
            meta: openN + ' open',
            keywords: 'tasks todo inbox checklist',
            run: () => openTasksPage(),
          },
          {
            icon: 'target',
            title: 'Today\u2019s tasks',
            meta: todayN + ' today',
            keywords: 'tasks today overdue due',
            run: () => openTasksPage('today'),
          },
        ]
      })
    }

    // ---------------------------------------------------------------- lifecycle

    ctx.onNoteChange((noteId) => scheduleScan(noteId, 300))
    ctx.onNoteOpen(() => scheduleScan(null, 150))
    ctx.onVaultChange((ev) => scheduleScan(ev && ev.noteId ? ev.noteId : null, 150))

    void scanVault()
  },
}
