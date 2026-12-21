// Kanban for Blink Note.
// A ```kanban fence holds a plain Markdown board: `## Column` headings followed
// by list items. The fence renders as a read-only board of columns and cards;
// the Markdown itself stays the single source of truth, so it syncs, diffs and
// exports like any other text. Click the board in the editor to edit it.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const pad = (n) => (n < 10 ? '0' : '') + n
const localDate = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())

// Parses YYYY-MM-DD as a local calendar day, rejecting impossible dates.
function parseDay(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
  if (!m) return null
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return localDate(d) === text ? d : null
}

// ---------------------------------------------------------------------------
// Parsing

const HEADING = /^\s{0,3}(#{1,6})(?:\s+(.*?))?(?:\s+#+)?\s*$/
const LIST_ITEM = /^(\s*)(?:[-*+]|\d{1,9}[.)])\s+(?:\[([ xX\-/>])\]\s*)?(.*)$/
const EMPTY_TASK = /^(\s*)(?:[-*+]|\d{1,9}[.)])\s*(?:\[([ xX\-/>])\])?\s*$/
const WIP = /\s*\((\d{1,3})\)$/

function indentWidth(ws) {
  let n = 0
  for (let i = 0; i < ws.length; i++) n += ws[i] === '\t' ? 4 : 1
  return n
}

function parseBoard(source) {
  const board = { title: '', columns: [] }
  let column = null
  let card = null
  let inComment = false
  const ensureColumn = () => {
    if (!column) {
      column = { title: '', limit: 0, cards: [] }
      board.columns.push(column)
    }
    return column
  }
  const addCard = (text, mark) => {
    const done = mark === 'x' || mark === 'X'
    card = { text: text.trim(), task: mark !== undefined, done, subs: [] }
    ensureColumn().cards.push(card)
  }
  const lines = String(source || '').replace(/\r\n?/g, '\n').split('\n')
  for (const raw of lines) {
    const trimmed = raw.trim()
    // Obsidian Kanban settings and comments: %% ... %%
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
      column = { title: title.trim(), limit, cards: [] }
      board.columns.push(column)
      continue
    }

    if (EMPTY_TASK.test(raw)) {
      // An empty "- [ ]" is a card still being typed: skip it.
      continue
    }

    const item = LIST_ITEM.exec(raw)
    if (item) {
      const nested = indentWidth(item[1]) >= 2 && card
      if (nested) {
        const mark = item[2]
        card.subs.push({ text: item[3].trim(), task: mark !== undefined, done: mark === 'x' || mark === 'X' })
      } else {
        addCard(item[3], item[2])
      }
      continue
    }

    // Indented text continues the card above; anything else is a card of its own.
    if (card && /^\s/.test(raw)) {
      card.text += (card.text ? ' ' : '') + trimmed
      continue
    }
    addCard(trimmed, undefined)
  }
  for (const col of board.columns) col.cards = col.cards.filter((c) => c.text || c.subs.length)
  return board
}

// Splits card text into inline tokens. Tags and due dates are pulled out as chips.
const INLINE = new RegExp(
  [
    '\\[\\[([^\\]\\n]+?)\\]\\]', // 1 wiki link
    '`([^`\\n]+)`', // 2 code
    '\\*\\*([^*\\n]+)\\*\\*', // 3 bold
    '__([^_\\n]+)__', // 4 bold
    '~~([^~\\n]+)~~', // 5 strike
    '==([^=\\n]+)==', // 6 highlight
    '\\*([^*\\s][^*\\n]*)\\*', // 7 italic
    '\\[([^\\]\\n]+)\\]\\([^)\\s]*\\)', // 8 Markdown link: label only
    '(^|\\s)@(?:\\{(\\d{4}-\\d{2}-\\d{2})\\}|\\[\\[(\\d{4}-\\d{2}-\\d{2})\\]\\]|(\\d{4}-\\d{2}-\\d{2}))(?![\\w-])', // 9 prefix, 10-12 due
    '(^|\\s)#([^\\s#.,;:!?()\\[\\]{}"\'`<>]*[^\\s#.,;:!?()\\[\\]{}"\'`<>\\d][^\\s#.,;:!?()\\[\\]{}"\'`<>]*)', // 13 prefix, 14 tag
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
// Rendering

function el(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

function dueInfo(day, done) {
  const date = parseDay(day)
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const diff = Math.round((date.getTime() - today.getTime()) / 86400000)
  let label = MONTHS[date.getMonth()] + ' ' + date.getDate()
  if (date.getFullYear() !== today.getFullYear()) label += ', ' + date.getFullYear()
  if (diff === 0) label = 'Today'
  else if (diff === 1) label = 'Tomorrow'
  else if (diff === -1) label = 'Yesterday'
  let state = 'later'
  if (!done && diff < 0) state = 'overdue'
  else if (!done && diff === 0) state = 'today'
  else if (!done && diff > 0 && diff <= 2) state = 'soon'
  const title = (state === 'overdue' ? 'Overdue, was due ' : 'Due ') + day
  return { label, state, title }
}

function renderInline(parent, tokens, meta, done, editor) {
  for (const t of tokens) {
    if (t.type === 'text') parent.append(document.createTextNode(t.value))
    else if (t.type === 'code') parent.append(el('code', 'bnkb-code', t.value))
    else if (t.type === 'bold') parent.append(el('strong', '', t.value))
    else if (t.type === 'italic') parent.append(el('em', '', t.value))
    else if (t.type === 'strike') parent.append(el('s', '', t.value))
    else if (t.type === 'mark') parent.append(el('mark', 'bnkb-mark', t.value))
    else if (t.type === 'wiki') {
      const parts = wikiParts(t.value)
      if (!parts.page) {
        parent.append(document.createTextNode(parts.label))
        continue
      }
      const link = el('button', 'bnkb-link', parts.label)
      link.type = 'button'
      link.dataset.bnkbTarget = parts.page
      link.title = 'Open ' + parts.page
      if (editor) link.tabIndex = -1
      parent.append(link)
    } else if (t.type === 'tag' && meta) {
      meta.append(el('span', 'bnkb-chip bnkb-tag', '#' + t.value))
    } else if (t.type === 'due' && meta) {
      const info = dueInfo(t.value, done)
      const chip = el('span', 'bnkb-chip bnkb-due', info.label)
      chip.dataset.state = info.state
      chip.title = info.title
      chip.setAttribute('aria-label', info.title)
      meta.append(chip)
    } else if (t.type === 'tag') parent.append(document.createTextNode('#' + t.value))
    else if (t.type === 'due') parent.append(document.createTextNode('@' + t.value))
  }
}

function renderCheck(done) {
  const box = el('span', 'bnkb-check')
  box.dataset.done = done ? 'true' : 'false'
  box.setAttribute('role', 'img')
  box.setAttribute('aria-label', done ? 'Done' : 'Not done')
  return box
}

function renderCard(card, editor) {
  const li = el('li', 'bnkb-card')
  if (card.done) li.classList.add('is-done')
  const row = el('div', 'bnkb-card-row')
  if (card.task) row.append(renderCheck(card.done))
  const body = el('div', 'bnkb-card-body')
  const text = el('div', 'bnkb-card-text')
  const meta = el('div', 'bnkb-meta')
  renderInline(text, tokenize(card.text), meta, card.done, editor)
  if (text.textContent.trim()) body.append(text)
  if (card.subs.length) {
    const subs = el('ul', 'bnkb-subs')
    let tasks = 0
    let finished = 0
    for (const sub of card.subs) {
      const item = el('li', 'bnkb-sub')
      if (sub.task) {
        tasks++
        if (sub.done) finished++
        item.append(renderCheck(sub.done))
      }
      else item.classList.add('is-note')
      if (sub.done) item.classList.add('is-done')
      const span = el('span', 'bnkb-sub-text')
      renderInline(span, tokenize(sub.text), null, sub.done, editor)
      item.append(span)
      subs.append(item)
    }
    if (tasks) {
      const progress = el('span', 'bnkb-chip bnkb-progress', finished + '/' + tasks)
      progress.title = finished + ' of ' + tasks + ' subtasks done'
      if (finished === tasks) progress.dataset.state = 'complete'
      meta.append(progress)
    }
    body.append(subs)
  }
  if (meta.childNodes.length) body.append(meta)
  row.append(body)
  li.append(row)
  return li
}

function renderColumn(column, editor) {
  const section = el('section', 'bnkb-col')
  const title = column.title || 'Untitled'
  section.setAttribute('aria-label', title)
  const head = el('header', 'bnkb-col-head')
  const name = el('div', 'bnkb-col-title')
  name.setAttribute('role', 'heading')
  name.setAttribute('aria-level', '3')
  renderInline(name, tokenize(title), null, false, editor)
  head.append(name)
  const count = el('span', 'bnkb-count', column.limit ? column.cards.length + '/' + column.limit : String(column.cards.length))
  if (column.limit && column.cards.length > column.limit) {
    count.dataset.state = 'over'
    count.title = 'Over the limit of ' + column.limit
  } else {
    count.title = column.cards.length === 1 ? '1 card' : column.cards.length + ' cards'
  }
  head.append(count)
  section.append(head)
  if (column.cards.length) {
    const list = el('ul', 'bnkb-cards')
    for (const card of column.cards) list.append(renderCard(card, editor))
    section.append(list)
  } else {
    section.append(el('p', 'bnkb-col-empty', 'No cards'))
  }
  return section
}

function render(host, source, editor) {
  const board = parseBoard(source)
  const root = el('div', 'bnkb')
  if (editor) root.classList.add('is-editor')
  const cardCount = board.columns.reduce((n, c) => n + c.cards.length, 0)

  if (!board.columns.length || (!cardCount && board.columns.every((c) => !c.title))) {
    const empty = el('div', 'bnkb-empty')
    empty.append(el('p', 'bnkb-empty-title', board.title || 'Empty board'))
    empty.append(el('p', 'bnkb-empty-text', 'Add a column with “## To do” and cards below it with “- [ ] Task”.'))
    if (editor) empty.append(el('p', 'bnkb-empty-hint', 'Tap or click to edit the board.'))
    root.append(empty)
    host.append(root)
    return root
  }

  let tasks = 0
  let done = 0
  for (const col of board.columns) {
    for (const card of col.cards) {
      if (card.task) tasks++
      if (card.done) done++
    }
  }
  if (board.title || tasks || editor) {
    const top = el('div', 'bnkb-top')
    const title = el('div', 'bnkb-title')
    if (board.title) renderInline(title, tokenize(board.title), null, false, editor)
    top.append(title)
    const right = el('div', 'bnkb-top-meta')
    if (tasks) right.append(el('span', 'bnkb-summary', done + ' of ' + tasks + ' done'))
    if (editor) {
      const hint = el('span', 'bnkb-hint')
      hint.append(el('span', 'bnkb-hint-pointer', 'Click to edit'))
      hint.append(el('span', 'bnkb-hint-touch', 'Tap to edit'))
      right.append(hint)
    }
    top.append(right)
    root.append(top)
  }

  const scroller = el('div', 'bnkb-board')
  scroller.setAttribute('role', 'region')
  scroller.setAttribute('aria-label', board.title ? board.title + ' board' : 'Kanban board')
  for (const column of board.columns) scroller.append(renderColumn(column, editor))
  root.append(scroller)
  host.append(root)
  return root
}

// ---------------------------------------------------------------------------
// Styles. Only theme tokens; calm, and comfortable on a phone.

const CSS = `
.blinknote-diagram:has(.bnkb){max-width:none;overflow:visible}
.bnkb { box-sizing: border-box; white-space: normal; font-family: var(--blinknote-font-ui); color: var(--blinknote-text); line-height: 1.45; -webkit-user-select: none; user-select: none; }
.bnkb .bnkb-top { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin: 0 2px 8px; min-height: 18px; }
.bnkb .bnkb-title { font-family: var(--blinknote-font-heading); font-size: 15px; font-weight: 600; color: var(--blinknote-text); min-width: 0; overflow-wrap: anywhere; }
.bnkb .bnkb-top-meta { display: flex; align-items: baseline; gap: 10px; flex-shrink: 0; font-size: 12px; color: var(--blinknote-text-muted); }
.bnkb .bnkb-summary { font-variant-numeric: tabular-nums; }
.bnkb .bnkb-hint { color: var(--blinknote-text-faint); opacity: 0; transition: opacity var(--blinknote-dur-base, 180ms) ease; }
.bnkb .bnkb-hint-touch { display: none; }
.bnkb.is-editor:hover .bnkb-hint { opacity: 1; }
@media (hover: none) {
  .bnkb .bnkb-hint { opacity: 1; }
  .bnkb .bnkb-hint-pointer { display: none; }
  .bnkb .bnkb-hint-touch { display: inline; }
}
.bnkb .bnkb-board { display: flex; align-items: flex-start; gap: 10px; overflow-x: auto; overflow-y: hidden; padding: 2px 2px 10px; scroll-snap-type: x proximity; scroll-padding: 0 2px; -webkit-overflow-scrolling: touch; overscroll-behavior-x: contain; }
.bnkb .bnkb-col { flex: 1 0 248px; max-width: 320px; min-width: 0; box-sizing: border-box; scroll-snap-align: start; background: var(--blinknote-surface); border: 1px solid var(--blinknote-border-soft); border-radius: var(--blinknote-radius-lg); padding: 10px 8px 8px; }
.bnkb .bnkb-col-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 0 4px 8px; }
.bnkb .bnkb-col-title { margin: 0; font-family: var(--blinknote-font-ui); font-size: 13px; font-weight: 600; line-height: 1.35; color: var(--blinknote-text-secondary); min-width: 0; overflow-wrap: anywhere; }
.bnkb .bnkb-count { flex-shrink: 0; min-width: 20px; padding: 1px 7px; box-sizing: border-box; text-align: center; border-radius: var(--blinknote-radius-pill); background: var(--blinknote-surface-subtle); color: var(--blinknote-text-muted); font-size: 11px; font-weight: 500; line-height: 16px; font-variant-numeric: tabular-nums; }
.bnkb .bnkb-count[data-state="over"] { background: var(--blinknote-warning-soft); color: var(--blinknote-warning); }
.bnkb .bnkb-cards { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.bnkb .bnkb-card { margin: 0; padding: 8px 10px; background: var(--blinknote-surface-elevated); border: 1px solid var(--blinknote-border); border-radius: var(--blinknote-radius-md); box-shadow: var(--blinknote-shadow-xs, none); font-size: 14px; }
.bnkb .bnkb-card-row { display: flex; align-items: flex-start; gap: 8px; }
.bnkb .bnkb-card-body { flex: 1 1 auto; min-width: 0; }
.bnkb .bnkb-card-text { overflow-wrap: anywhere; color: var(--blinknote-text); }
.bnkb .bnkb-card.is-done { background: transparent; box-shadow: none; border-color: var(--blinknote-border-soft); }
.bnkb .bnkb-card.is-done .bnkb-card-text { color: var(--blinknote-text-muted); text-decoration: line-through; text-decoration-color: var(--blinknote-text-faint); }
.bnkb .bnkb-check { flex-shrink: 0; position: relative; width: 14px; height: 14px; margin-top: 3px; box-sizing: border-box; border: 1.5px solid var(--blinknote-border-strong); border-radius: var(--blinknote-radius-xs); }
.bnkb .bnkb-check[data-done="true"] { background: var(--blinknote-text-faint); border-color: var(--blinknote-text-faint); }
.bnkb .bnkb-check[data-done="true"]::after { content: ''; position: absolute; left: 3px; top: 0; width: 4px; height: 8px; border: solid var(--blinknote-bg); border-width: 0 1.5px 1.5px 0; transform: rotate(45deg); }
.bnkb .bnkb-meta { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 6px; }
.bnkb .bnkb-chip { display: inline-block; max-width: 100%; box-sizing: border-box; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 1px 7px; border-radius: var(--blinknote-radius-pill); background: var(--blinknote-surface-subtle); color: var(--blinknote-text-secondary); font-size: 11px; font-weight: 500; line-height: 16px; font-variant-numeric: tabular-nums; }
.bnkb .bnkb-tag { background: var(--blinknote-accent-soft); color: var(--blinknote-accent); }
.bnkb .bnkb-due[data-state="overdue"] { background: var(--blinknote-danger-soft); color: var(--blinknote-danger); }
.bnkb .bnkb-due[data-state="today"] { background: var(--blinknote-warning-soft); color: var(--blinknote-warning); }
.bnkb .bnkb-due[data-state="soon"] { color: var(--blinknote-text); }
.bnkb .bnkb-progress[data-state="complete"] { background: var(--blinknote-success-soft); color: var(--blinknote-success); }
.bnkb .bnkb-card.is-done .bnkb-chip { background: transparent; color: var(--blinknote-text-faint); padding-left: 0; }
.bnkb .bnkb-subs { list-style: none; margin: 6px 0 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
.bnkb .bnkb-sub { display: flex; align-items: flex-start; gap: 6px; font-size: 13px; color: var(--blinknote-text-secondary); overflow-wrap: anywhere; }
.bnkb .bnkb-sub .bnkb-check { width: 12px; height: 12px; margin-top: 3px; }
.bnkb .bnkb-sub .bnkb-check[data-done="true"]::after { left: 2px; width: 3px; height: 6px; }
.bnkb .bnkb-sub.is-note::before { content: '·'; color: var(--blinknote-text-faint); }
.bnkb .bnkb-sub.is-done .bnkb-sub-text { color: var(--blinknote-text-faint); text-decoration: line-through; }
.bnkb .bnkb-code { font-family: var(--blinknote-font-mono); font-size: 12px; padding: 0 4px; border-radius: var(--blinknote-radius-xs); background: var(--blinknote-code-bg); }
.bnkb .bnkb-mark { background: var(--blinknote-highlight); color: inherit; border-radius: 2px; padding: 0 2px; }
.bnkb .bnkb-link { all: unset; display: inline; cursor: pointer; color: var(--blinknote-accent); background: var(--blinknote-accent-soft); padding: 0 4px; border-radius: var(--blinknote-radius-xs); overflow-wrap: anywhere; -webkit-tap-highlight-color: transparent; }
.bnkb .bnkb-link:hover { text-decoration: underline; text-underline-offset: 3px; }
.bnkb .bnkb-link:focus-visible { outline: 2px solid var(--blinknote-accent); outline-offset: 1px; }
.bnkb .bnkb-card.is-done .bnkb-link { color: var(--blinknote-text-muted); background: transparent; padding: 0; }
.bnkb .bnkb-col-empty { margin: 0; padding: 14px 8px; text-align: center; font-size: 12px; color: var(--blinknote-text-faint); border: 1px dashed var(--blinknote-border); border-radius: var(--blinknote-radius-md); }
.bnkb .bnkb-empty { padding: 18px 16px; text-align: center; border: 1px dashed var(--blinknote-border-strong); border-radius: var(--blinknote-radius-lg); background: var(--blinknote-surface); }
.bnkb .bnkb-empty p { margin: 0; }
.bnkb .bnkb-empty-title { font-size: 14px; font-weight: 600; color: var(--blinknote-text-secondary); }
.bnkb .bnkb-empty-text { margin-top: 4px; font-size: 13px; color: var(--blinknote-text-muted); }
.bnkb .bnkb-empty-hint { margin-top: 8px; font-size: 12px; color: var(--blinknote-text-faint); }
@media (max-width: 600px) {
  .bnkb .bnkb-board { scroll-snap-type: x mandatory; gap: 8px; }
  .bnkb .bnkb-col { flex: 0 0 80%; max-width: none; }
}
`

export default {
  kind: 'plugin',
  id: 'community.kanban',
  name: 'Kanban',
  description: 'Turn a ```kanban block of ## columns and - [ ] cards into a calm board with tags, due dates and [[links]]. Type /kanban.',
  version: '1.1.0',
  apiVersion: 1,

  activate(ctx) {
    ctx.addStyle(CSS)

    ctx.registerCodeBlockRenderer('kanban', (host, source, context) => {
      const editor = Boolean(context && context.editor)
      const root = render(host, source, editor)

      // Break out of the narrow reading column (.blinknote-page) to use the full
      // available canvas width, so multi-column boards breathe without cramping.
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
        const shift = Math.round(cr.left + pad - hr.left)
        root.style.width = targetW + 'px'
        root.style.marginLeft = shift + 'px'
      }
      const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(fitFullWidth) : null
      const scrollHost = host.closest('.blinknote-canvas-scroll') || host.closest('.blinknote-preview')
      if (ro && scrollHost) ro.observe(scrollHost)
      if (ro) ro.observe(host)
      window.addEventListener('resize', fitFullWidth)
      requestAnimationFrame(fitFullWidth)

      // Links open notes. Keep their presses away from the editor so a tap on a
      // link does not first move the caret into the fence and unmount the board.
      const isLink = (target) => target && target.closest && target.closest('.bnkb-link')
      const onPress = (e) => {
        if (isLink(e.target)) {
          e.stopPropagation()
          return
        }
        // Dragging the board's own scrollbar should scroll, not start editing.
        const board = e.target && e.target.classList && e.target.classList.contains('bnkb-board') ? e.target : null
        if (board && typeof e.offsetY === 'number' && board.clientHeight > 0 && e.offsetY >= board.clientHeight) e.stopPropagation()
      }
      const onClick = (e) => {
        const link = isLink(e.target)
        if (!link) return
        e.preventDefault()
        e.stopPropagation()
        const target = link.dataset.bnkbTarget
        if (target) {
          Promise.resolve()
            .then(() => ctx.vault.openOrCreateByTitle(target))
            .catch(() => ctx.toast('Couldn’t open “' + target + '”'))
        }
      }
      root.addEventListener('mousedown', onPress)
      root.addEventListener('pointerdown', onPress)
      root.addEventListener('pointerup', onPress)
      root.addEventListener('click', onClick)
      return () => {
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
        // Start on a fresh line and keep a blank line around the block.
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
        // Caret goes after "- [ ] " in the first To do card.
        editorCtx.insertBlockText(prefix + body + suffix, leading + 2, 6)
      },
    })
  },
}
