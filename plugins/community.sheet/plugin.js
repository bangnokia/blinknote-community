// Sheet: a small spreadsheet inside a note.
// The note holds plain CSV in a ```sheet block, so sync, search and history
// work as usual and other apps can still read it. Letters, row numbers and
// buttons stay hidden until the sheet has the keyboard.

const ID = 'community.sheet'

const CSS = `
/* Sheets read as a quiet table. Focus reveals the grid around the numbers. */
.bn-sheet {
  --sheet-gutter: 28px;
  max-width: 100%;
  margin: 0.4em 0;
  color: var(--blinknote-text);
  font-family: var(--blinknote-font-editor);
  overflow-x: auto;
}

.bn-sheet.is-block {
  max-width: none;
  margin: 0;
  overflow: visible;
}

/* Row numbers hang in the page margin so the first column lines up with text. */
.bn-sheet-scroll {
  position: relative;
  margin-left: calc(-1 * var(--sheet-gutter));
  padding: 0 2px 2px 0;
  overflow-x: auto;
  overflow-y: hidden;
  overscroll-behavior-x: contain;
  scrollbar-width: thin;
  scrollbar-color: var(--blinknote-border) transparent;
}

.bn-sheet-table {
  border-collapse: separate;
  border-spacing: 0;
  font-size: 15px;
  line-height: 22px;
  font-variant-numeric: tabular-nums;
}

.bn-sheet-table :is(th, td) {
  box-sizing: border-box;
  min-width: 96px;
  max-width: 320px;
  height: 35px;
  padding: 6px 12px;
  border: 0 solid transparent;
  border-width: 0 1px 1px 0;
  border-bottom-color: var(--blinknote-border-soft);
  background: none;
  font-size: 15px;
  font-weight: 400;
  text-align: left;
  vertical-align: top;
  overflow-wrap: break-word;
  scroll-margin: 72px 40px;
}

.bn-sheet-table .is-header th {
  border-bottom-color: var(--blinknote-border-strong);
  font-weight: 600;
}

.bn-sheet-table .is-total td {
  border-top: 1px solid var(--blinknote-border-strong);
  border-bottom-color: transparent;
  font-weight: 600;
}

.bn-sheet-table :is(th, td).is-number {
  text-align: right;
}

.bn-sheet-table td.is-error {
  color: var(--blinknote-danger);
}

.bn-sheet-table .is-selected {
  background: var(--blinknote-accent-soft);
}

.bn-sheet-table .bn-sheet-letters th,
.bn-sheet-table .bn-sheet-number {
  height: 20px;
  padding: 0 4px;
  border-color: transparent;
  color: var(--blinknote-text-faint);
  font-family: var(--blinknote-font-ui);
  font-size: var(--blinknote-text-xs);
  font-weight: 400;
  line-height: 20px;
  text-align: center;
  user-select: none;
  opacity: 0;
  transition: opacity var(--blinknote-dur-fast) ease;
}

.bn-sheet-table .bn-sheet-number,
.bn-sheet-letters th:first-child {
  width: var(--sheet-gutter);
  min-width: var(--sheet-gutter);
  max-width: var(--sheet-gutter);
}

.bn-sheet-table .bn-sheet-number {
  padding: 0;
  line-height: 34px;
  white-space: nowrap;
}

.bn-sheet-table .is-header .bn-sheet-number {
  border-color: transparent;
  font-weight: 400;
}

.bn-sheet-table.is-editable :is(th, td) {
  transition: border-color var(--blinknote-dur-fast) ease;
}

.bn-sheet.is-active .bn-sheet-table [data-r] {
  border-right-color: var(--blinknote-border-soft);
}

.bn-sheet.is-active :is(.bn-sheet-letters th, .bn-sheet-number) {
  opacity: 1;
}

.bn-sheet-input {
  position: absolute;
  top: 0;
  left: 0;
  box-sizing: border-box;
  margin: 0;
  padding: 6px 12px;
  border: 0;
  border-radius: 3px;
  outline: 0 !important;
  background: transparent;
  color: transparent;
  caret-color: transparent;
  font: inherit;
  font-size: 15px;
  line-height: 22px;
  cursor: default;
  opacity: 0;
  pointer-events: none;
}

.bn-sheet-input.is-number {
  text-align: right;
}

.bn-sheet-input::selection {
  background: transparent;
  color: transparent;
}

.bn-sheet.is-active .bn-sheet-input {
  box-shadow: inset 0 0 0 2px var(--blinknote-accent);
  opacity: 1;
  pointer-events: auto;
}

.bn-sheet.is-editing .bn-sheet-input {
  background: var(--blinknote-surface-elevated);
  color: var(--blinknote-text);
  caret-color: var(--blinknote-caret-insert);
  cursor: text;
}

.bn-sheet.is-editing .bn-sheet-input::selection {
  background: var(--blinknote-selection);
  color: var(--blinknote-text);
}

/* The bar keeps its space, so focusing a sheet never moves the text below. */
.bn-sheet-bar {
  display: flex;
  align-items: center;
  gap: 2px;
  height: 34px;
  margin-left: -8px;
  overflow-x: auto;
  scrollbar-width: none;
  user-select: none;
  visibility: hidden;
  opacity: 0;
}

.bn-sheet.is-active .bn-sheet-bar {
  visibility: visible;
  opacity: 1;
  transition: opacity var(--blinknote-dur-fast) ease;
}

.bn-sheet-bar .bn-sheet-action[aria-pressed='true'] {
  color: var(--blinknote-accent);
}

.bn-sheet-delete {
  margin-left: auto;
}

@media (max-width: 720px) {
  .bn-sheet.is-block {
    --sheet-gutter: 0px;
  }

  .bn-sheet-table .bn-sheet-number,
  .bn-sheet-letters th:first-child {
    display: none;
  }

  .bn-sheet-bar {
    height: 42px;
  }
}

.bn-sheet-action {
  flex: none;
  padding: 6px 8px;
  border: 0;
  border-radius: var(--blinknote-radius-xs);
  background: transparent;
  color: var(--blinknote-text-secondary);
  font: 500 12px/1 var(--blinknote-font-ui);
  white-space: nowrap;
  cursor: pointer;
  transition: background-color var(--blinknote-dur-fast) ease, color var(--blinknote-dur-fast) ease;
}

.bn-sheet-action:disabled {
  opacity: 0.35;
  cursor: default;
}

.bn-sheet-action:active:not(:disabled) {
  background: var(--blinknote-item-hover);
  color: var(--blinknote-text);
}

.bn-sheet-action.is-danger:active:not(:disabled) {
  background: var(--blinknote-danger-soft);
  color: var(--blinknote-danger);
}

.bn-sheet-separator {
  flex: none;
  width: 1px;
  height: 14px;
  margin: 0 4px;
  background: var(--blinknote-border);
}

@media (hover: hover) {
  .bn-sheet-action:hover:not(:disabled) {
    background: var(--blinknote-item-hover);
    color: var(--blinknote-text);
  }

  .bn-sheet-action.is-danger:hover:not(:disabled) {
    background: var(--blinknote-danger-soft);
    color: var(--blinknote-danger);
  }
}

@media (max-width: 720px) {
  .bn-sheet-action {
    padding: 12px 10px;
  }
}
`

// ---------- CSV ----------
/** A sheet is a `sheet` fence that holds CSV. Its first row is the header. */

function pad(rows) {
  const width = Math.max(1, ...rows.map((row) => row.length))
  return rows.map((row) => (row.length === width ? row : [...row, ...Array(width - row.length).fill('')]))
}

/** Splits CSV or TSV text. Line breaks inside quoted cells become spaces. */
function parseCells(text, delimiter = ',') {
  const rows = []
  let row = []
  let cell = ''
  let quoted = false
  let wasQuoted = false
  const endCell = () => {
    row.push(wasQuoted ? cell.replace(/\s*\n\s*/g, ' ') : cell.trim())
    cell = ''
    wasQuoted = false
  }
  const endRow = () => {
    const blank = !row.length && !wasQuoted && !cell.trim()
    if (blank) cell = ''
    else {
      endCell()
      rows.push(row)
    }
    row = []
  }
  const source = text.replace(/\r\n?/g, '\n')
  for (let i = 0; i < source.length; i++) {
    const char = source[i]
    if (quoted) {
      if (char !== '"') cell += char
      else if (source[i + 1] === '"') cell += source[++i]
      else quoted = false
    } else if (char === '"' && !cell.trim() && !wasQuoted) {
      cell = ''
      quoted = wasQuoted = true
    } else if (char === delimiter) endCell()
    else if (char === '\n') endRow()
    else if (!wasQuoted || char.trim()) cell += char
  }
  endRow()
  return pad(rows.length ? rows : [['']])
}

const parseSheet = (source) => parseCells(source)

/** One line per row, so sync merges rows. A cell can never close the fence. */
function formatSheet(rows) {
  return rows
    .map((row) =>
      row
        .map((value) => {
          const text = value.replace(/\s*[\r\n]+\s*/g, ' ')
          return /[",]|^\s|\s$|^[`~]/.test(text) || (!text && row.length === 1) ? '"' + text.replace(/"/g, '""') + '"' : text
        })
        .join(','),
    )
    .join('\n')
}

const formatTsv = (rows) => rows.map((row) => row.map((cell) => cell.replace(/[\t\r\n]+/g, ' ')).join('\t')).join('\n')

/** Cells from a clipboard: a spreadsheet's TSV, regular CSV, or lines of text. */
function parseClipboard(text) {
  if (text.includes('\t')) return parseCells(text, '\t')
  const lines = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n')
  if (lines.length > 1 && lines.every((line) => line.includes(','))) {
    const rows = lines.map((line) => parseCells(line)[0])
    if (rows.every((row) => row.length === rows[0].length)) return rows
  }
  return lines.map((line) => [line.trim()])
}

// ---------- references ----------

/** Zero-based, inclusive cell bounds. */

function colName(col) {
  let name = ''
  for (let n = col + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name
  return name
}

const colIndex = (name) => [...name.toUpperCase()].reduce((n, char) => n * 26 + char.charCodeAt(0) - 64, 0) - 1

const cellName = (r, c) => colName(c) + (r + 1)

// Strings, references, then any other word so LOG10( is never read as a cell.
const TOKENS =
  /"(?:[^"]|"")*"|(\$?)([A-Za-z]{1,3})(\$?)([1-9]\d{0,5})(?::(\$?)([A-Za-z]{1,3})(\$?)([1-9]\d{0,5}))?(?![\w(])|[A-Za-z_][\w.]*/g

/** Rewrites every reference in a formula. Returning null marks it as lost. */
function mapRefs(source, map) {
  if (!source.startsWith('=')) return source
  return source.replace(TOKENS, (match, d1, c1, d2, r1, d3, c2, d4, r2) => {
    if (!c1) return match
    const ref = (cf, c, rf, r) => ({ row: Number(r) - 1, col: colIndex(c), rowFixed: !!rf, colFixed: !!cf })
    const next = map(ref(d1, c1, d2, r1), c2 ? ref(d3, c2, d4, r2) : null)
    if (!next || next.some((end) => end && (end.row < 0 || end.col < 0))) return '#REF!'
    const show = (end) => (end.colFixed ? '$' : '') + colName(end.col) + (end.rowFixed ? '$' : '') + (end.row + 1)
    return show(next[0]) + (next[1] ? ':' + show(next[1]) : '')
  })
}

/** Moves relative references, as when a formula is copied to another cell. */
function shiftFormula(source, rows, cols) {
  const shift = (ref) => ({ ...ref, row: ref.row + (ref.rowFixed ? 0 : rows), col: ref.col + (ref.colFixed ? 0 : cols) })
  return mapRefs(source, (from, to) => [shift(from), to && shift(to)])
}

const AGGREGATE = /^=\s*(?:SUM|AVERAGE|COUNT|COUNTA|MIN|MAX|MEDIAN)\(\s*([A-Z]{1,3})\d+\s*:\s*([A-Z]{1,3})(\d+)\s*\)$/i

/** The last row is a total row when a cell sums up everything above it. */
function totalRow(rows) {
  const last = rows.length - 1
  if (last < 2) return -1
  return rows[last].some((cell, c) => {
    const match = AGGREGATE.exec(cell)
    return match && colIndex(match[1]) === c && colIndex(match[2]) === c && Number(match[3]) === last
  })
    ? last
    : -1
}

/** One past the last row between the header and the total row. */
function bodyEnd(rows) {
  const total = totalRow(rows)
  return total < 0 ? rows.length : total
}

function grow(rows, axis, at, count) {
  const total = totalRow(rows)
  return rows.map((row, r) =>
    row.map((cell) =>
      mapRefs(cell, (from, to) => {
        const end = to ?? from
        // A new last row also belongs in the totals.
        const extend = axis === 'row' && !!to && r === total && at === total && end.row === at - 1
        const move = (ref, grows = false) => (ref[axis] >= at || grows ? { ...ref, [axis]: ref[axis] + count } : ref)
        return [move(from), to && move(to, extend)]
      }),
    ),
  )
}

function shrink(rows, axis, at, count) {
  return rows.map((row) =>
    row.map((cell) =>
      mapRefs(cell, (from, to) => {
        const lo = from[axis]
        const hi = (to ?? from)[axis]
        if (lo >= at && hi < at + count) return null
        const start = lo >= at + count ? lo - count : Math.min(lo, at)
        const end = hi >= at + count ? hi - count : Math.min(hi, at - 1)
        return [{ ...from, [axis]: start }, to && { ...to, [axis]: end }]
      }),
    ),
  )
}

function insertRow(rows, at) {
  const next = grow(rows, 'row', at, 1)
  next.splice(at, 0, Array(rows[0].length).fill(''))
  return next
}

const insertCol = (rows, at) => grow(rows, 'col', at, 1).map((row) => [...row.slice(0, at), '', ...row.slice(at)])

function deleteRows(rows, at, count) {
  if (count >= rows.length) return [Array(rows[0].length).fill('')]
  const kept = rows.filter((_, r) => r < at || r >= at + count)
  return shrink(kept, 'row', at, count)
}

function deleteCols(rows, at, count) {
  if (count >= rows[0].length) return rows.map(() => [''])
  return shrink(
    rows.map((row) => row.filter((_, c) => c < at || c >= at + count)),
    'col',
    at,
    count,
  )
}

/** Sorts the rows between the header and the total row. Blanks stay last. */
function sortRows(rows, values, descending) {
  const end = bodyEnd(rows)
  const order = Array.from({ length: Math.max(0, end - 1) }, (_, i) => i + 1)
  const blank = (value) => value === null || value === ''
  order.sort((x, y) => {
    const a = values[x]
    const b = values[y]
    if (blank(a) || blank(b)) return Number(blank(a)) - Number(blank(b)) || x - y
    const compared =
      typeof a === 'number' && typeof b === 'number'
        ? a - b
        : typeof a === 'number'
          ? -1
          : typeof b === 'number'
            ? 1
            : a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
    return (descending ? -compared : compared) || x - y
  })
  // A formula about its own row keeps pointing at that row.
  const moved = order.map((from, i) =>
    rows[from].map((cell) =>
      mapRefs(cell, (start, stop) => {
        const move = (ref) => ({ ...ref, row: i + 1 })
        return start.row === from && (!stop || stop.row === from) ? [move(start), stop && move(stop)] : [start, stop]
      }),
    ),
  )
  return [rows[0], ...moved, ...rows.slice(end)]
}

// ---------- formulas ----------

/** How a typed number looked, so results of a formula can look the same. */

class FormulaError extends Error {
  code
  constructor(code) {
    super(code)
    this.code = code
  }
}
const fail = (code) => {
  throw new FormulaError(code)
}

const NUMBER = /^([-+]?)\s*([$€£¥₫₹₩]?)\s*([-+]?)(\d[\d,.]*|\.\d+)\s*([%€₫đ]?)$/

/** Reads 1200, 1,200.50, -$40, 12% and 600.000đ. */
function parseNumber(text) {
  const match = NUMBER.exec(text.trim())
  if (!match || (match[1] && match[3])) return null
  const [, before, prefix, after, digits, suffix] = match
  const dong = suffix === 'đ' || suffix === '₫' || prefix === '₫'
  let plain = digits
  let group = ''
  // The dong has no cents, so its dots separate thousands.
  if (dong && /^\d{1,3}(\.\d{3})+$/.test(digits)) {
    plain = digits.replace(/\./g, '')
    group = '.'
  } else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(digits)) {
    plain = digits.replace(/,/g, '')
    group = ','
  } else if (!/^(\d+\.?\d*|\.\d+)$/.test(digits)) return null
  const size = Number(plain) / (suffix === '%' ? 100 : 1)
  return {
    v: before === '-' || after === '-' ? -size : size,
    f: { prefix, suffix, decimals: plain.split('.')[1]?.length ?? 0, group },
  }
}

const isMoney = (f) => !!f && (!!f.prefix || (!!f.suffix && f.suffix !== '%'))

function showNumber(value, f) {
  if (!Number.isFinite(value)) return '#NUM!'
  const percent = f?.suffix === '%'
  const n = Number((percent ? value * 100 : value).toPrecision(14))
  const size = Math.abs(n)
  if (!f?.prefix && !f?.suffix && size >= 1e15) return String(n)
  const dong = f?.prefix === '₫' || f?.suffix === '₫' || f?.suffix === 'đ'
  let digits
  if (dong) digits = size.toFixed(0)
  else if (isMoney(f)) digits = size.toFixed(f.decimals || !Number.isInteger(n) ? 2 : 0)
  else if (percent) digits = size.toFixed(Math.max(f.decimals, Number.isInteger(n) ? 0 : 1))
  else if (size && size < 1) digits = String(Number(size.toPrecision(4)))
  else digits = String(Number(size.toFixed(Math.max(2, f?.decimals ?? 0))))
  const group = dong ? f?.group || '.' : isMoney(f) ? ',' : f?.group
  if (group && !digits.includes('e')) {
    const [whole, rest] = digits.split('.')
    digits = whole.replace(/\B(?=(\d{3})+$)/g, group) + (rest ? '.' + rest : '')
  }
  return (n < 0 && Number(digits.replace(/[^\d]/g, '')) ? '-' : '') + (f?.prefix ?? '') + digits + (f?.suffix ?? '')
}

function toNumber(value) {
  if (typeof value.v === 'number') return value.v
  if (value.v === null || value.v === '') return 0
  if (typeof value.v === 'boolean') return Number(value.v)
  return parseNumber(value.v)?.v ?? fail('#VALUE!')
}

function toText({ v, f }) {
  if (v === null) return ''
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE'
  return typeof v === 'number' ? showNumber(v, f) : v
}

const toBool = (value) =>
  typeof value.v === 'string' && /^(true|false)$/i.test(value.v) ? value.v.toLowerCase() === 'true' : toNumber(value) !== 0

function compare(a, b) {
  if (a === null) a = typeof b === 'string' ? '' : 0
  if (b === null) b = typeof a === 'string' ? '' : 0
  if (typeof a === 'string' && typeof b === 'string') {
    const [x, y] = [a.toLowerCase(), b.toLowerCase()]
    return x < y ? -1 : x > y ? 1 : 0
  }
  if (typeof a === 'string') return 1
  if (typeof b === 'string') return -1
  return Number(a) - Number(b)
}

function holds(op, a, b) {
  const order = compare(a, b)
  switch (op) {
    case '=':
      return order === 0
    case '<>':
      return order !== 0
    case '<':
      return order < 0
    case '>':
      return order > 0
    case '<=':
      return order <= 0
    default:
      return order >= 0
  }
}

/** Computes every cell. Literals keep the text exactly as typed. */
function evaluateSheet(rows) {
  const height = rows.length
  const width = rows[0]?.length ?? 0
  const done = rows.map((row) => Array(row.length))
  const busy = new Set()

  const read = (r, c) => {
    if (r >= height || c >= width) return { v: null }
    const saved = done[r][c]
    if (saved instanceof FormulaError) throw saved
    if (saved) return saved
    const raw = rows[r][c]
    if (!isFormula(raw)) {
      const number = parseNumber(raw)
      return (done[r][c] = number ?? { v: raw === '' ? null : raw })
    }
    const key = r * width + c
    if (busy.has(key)) return fail('#CIRC!')
    busy.add(key)
    try {
      return (done[r][c] = parse(raw.slice(1)).get())
    } catch (error) {
      // Very long chains and deep nesting can run out of stack.
      const known = error instanceof FormulaError ? error : new FormulaError('#ERROR!')
      done[r][c] = known
      throw known
    } finally {
      busy.delete(key)
    }
  }

  // Cells of a range, or a single computed value.
  const each = (node, visit) => {
    if (!node.rect) return visit(node.get(), false)
    const { r1, c1, r2, c2 } = node.rect
    for (let r = r1; r <= Math.min(r2, height - 1); r++) {
      for (let c = c1; c <= Math.min(c2, width - 1); c++) visit(read(r, c), true)
    }
  }

  const numbers = (nodes) => {
    const list = []
    let f
    for (const node of nodes)
      each(node, (value, inRange) => {
        if (inRange && typeof value.v !== 'number') return
        list.push(toNumber(value))
        if (!f || (!isMoney(f) && isMoney(value.f)))
          f = value.f && { ...value.f, decimals: Math.max(value.f.decimals, f?.decimals ?? 0) }
        else if (value.f) f = { ...f, decimals: Math.max(f.decimals, value.f.decimals) }
      })
    return { list, f }
  }

  const matching = (test, range, from = range) => {
    if (!range.rect || !from.rect) return fail('#VALUE!')
    const wanted = test.get()
    const match = typeof wanted.v === 'string' ? /^(<=|>=|<>|<|>|=)?(.*)$/s.exec(wanted.v) : null
    const target = match ? (parseNumber(match[2])?.v ?? match[2]) : wanted.v
    const list = []
    const { r1, c1, r2, c2 } = range.rect
    for (let r = r1; r <= Math.min(r2, height - 1); r++) {
      for (let c = c1; c <= Math.min(c2, width - 1); c++) {
        const { v } = read(r, c)
        const op = match?.[1] ?? '='
        // A blank or a word is never "less than 5".
        if (typeof target === 'number' && typeof v !== 'number' ? op === '<>' : holds(op, v, target)) {
          list.push(read(from.rect.r1 + r - r1, from.rect.c1 + c - c1))
        }
      }
    }
    return list
  }

  const fold = (values) => numbers(values.filter(({ v }) => typeof v === 'number').map((value) => ({ get: () => value })))
  const sum = (list) => list.reduce((a, b) => a + b, 0)
  const need = (nodes, min, max = min) => {
    if (nodes.length < min || nodes.length > max) fail('#ERROR!')
  }
  const rounded = (nodes, round) => {
    need(nodes, 1, 2)
    const { v, f } = { ...nodes[0].get(), v: toNumber(nodes[0].get()) }
    const digits = nodes[1] ? Math.trunc(toNumber(nodes[1].get())) : 0
    const scale = 10 ** Math.abs(digits)
    // Nudge by a relative epsilon so 1.005 rounds to 1.01.
    const size = Math.abs(v) * (1 + Number.EPSILON)
    const size2 = digits < 0 ? round(size / scale) * scale : round(size * scale) / scale
    return { v: Math.sign(v) * size2, f: f && { ...f, decimals: Math.max(0, digits) } }
  }

  const call = (name, a) => {
    switch (name) {
      case 'SUM': {
        const { list, f } = numbers(a)
        return { v: sum(list), f }
      }
      case 'PRODUCT': {
        const { list, f } = numbers(a)
        return { v: list.reduce((x, y) => x * y, 1), f }
      }
      case 'AVERAGE': {
        const { list, f } = numbers(a)
        return list.length ? { v: sum(list) / list.length, f } : fail('#DIV/0!')
      }
      case 'MIN': {
        const { list, f } = numbers(a)
        return { v: list.reduce((x, y) => Math.min(x, y), list[0] ?? 0), f }
      }
      case 'MAX': {
        const { list, f } = numbers(a)
        return { v: list.reduce((x, y) => Math.max(x, y), list[0] ?? 0), f }
      }
      case 'MEDIAN': {
        const { list, f } = numbers(a)
        if (!list.length) return fail('#NUM!')
        list.sort((x, y) => x - y)
        const mid = list.length >> 1
        return { v: list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2, f }
      }
      case 'COUNT':
        return { v: numbers(a).list.length }
      case 'COUNTA': {
        let count = 0
        for (const node of a)
          each(node, ({ v }) => {
            if (v !== null) count++
          })
        return { v: count }
      }
      case 'COUNTIF':
        need(a, 2)
        return { v: matching(a[1], a[0]).length }
      case 'SUMIF': {
        need(a, 2, 3)
        const { list, f } = fold(matching(a[1], a[0], a[2]))
        return { v: sum(list), f }
      }
      case 'AVERAGEIF': {
        need(a, 2, 3)
        const { list, f } = fold(matching(a[1], a[0], a[2]))
        return list.length ? { v: sum(list) / list.length, f } : fail('#DIV/0!')
      }
      case 'IF':
        need(a, 2, 3)
        return toBool(a[0].get()) ? a[1].get() : (a[2]?.get() ?? { v: false })
      case 'IFERROR':
        need(a, 2)
        try {
          return a[0].get()
        } catch {
          return a[1].get()
        }
      case 'AND':
      case 'OR': {
        const list = []
        for (const node of a)
          each(node, (value, inRange) => {
            if (!inRange || value.v !== null) list.push(toBool(value))
          })
        return { v: name === 'AND' ? list.every(Boolean) : list.some(Boolean) }
      }
      case 'NOT':
        need(a, 1)
        return { v: !toBool(a[0].get()) }
      case 'ROUND':
        return rounded(a, Math.round)
      case 'ROUNDUP':
        return rounded(a, (n) => Math.ceil(n * (1 - 4 * Number.EPSILON)))
      case 'ROUNDDOWN':
        return rounded(a, Math.floor)
      case 'INT': {
        need(a, 1)
        const x = a[0].get()
        return { v: Math.floor(toNumber(x)), f: x.f && { ...x.f, decimals: 0 } }
      }
      case 'ABS': {
        need(a, 1)
        const x = a[0].get()
        return { v: Math.abs(toNumber(x)), f: x.f }
      }
      case 'SQRT': {
        need(a, 1)
        const x = toNumber(a[0].get())
        return x < 0 ? fail('#NUM!') : { v: Math.sqrt(x) }
      }
      case 'POWER':
        need(a, 2)
        return { v: toNumber(a[0].get()) ** toNumber(a[1].get()) }
      case 'MOD': {
        need(a, 2)
        const x = toNumber(a[0].get())
        const y = toNumber(a[1].get())
        return y ? { v: x - y * Math.floor(x / y) } : fail('#DIV/0!')
      }
      case 'CONCAT':
      case 'CONCATENATE': {
        let text = ''
        for (const node of a)
          each(node, (value) => {
            text += toText(value)
          })
        return { v: text }
      }
      case 'LEN':
        need(a, 1)
        return { v: toText(a[0].get()).length }
      case 'UPPER':
        need(a, 1)
        return { v: toText(a[0].get()).toUpperCase() }
      case 'LOWER':
        need(a, 1)
        return { v: toText(a[0].get()).toLowerCase() }
      case 'TRIM':
        need(a, 1)
        return { v: toText(a[0].get()).trim().replace(/\s+/g, ' ') }
      default:
        return fail('#NAME?')
    }
  }

  const arithmetic = (op, left, right) => {
    const a = left.get()
    const b = right.get()
    if (op === '&') return { v: toText(a) + toText(b) }
    if (/[=<>]/.test(op)) return { v: holds(op, a.v, b.v) }
    const x = toNumber(a)
    const y = toNumber(b)
    const money = isMoney(a.f) ? a.f : isMoney(b.f) ? b.f : undefined
    const decimals = Math.max(a.f?.decimals ?? 0, b.f?.decimals ?? 0)
    if (op === '+' || op === '-') {
      const f = money ?? (a.f?.suffix || !b.f?.suffix ? (a.f ?? b.f) : undefined)
      return { v: op === '+' ? x + y : x - y, f: f && { ...f, decimals } }
    }
    if (op === '*') {
      const f = money ?? [a.f, b.f].find((format) => format && format.suffix !== '%')
      return { v: x * y, f }
    }
    if (op === '/') {
      if (!y) return fail('#DIV/0!')
      // Money divided by money is a ratio.
      return { v: x / y, f: isMoney(b.f) ? undefined : a.f }
    }
    return { v: x ** y }
  }

  function parse(source) {
    const tokens =
      source.match(
        /"(?:[^"]|"")*"|#[A-Z\d/]+[!?]|\d+\.?\d*(?:e[-+]?\d+)?|\.\d+|\$?[A-Za-z]{1,3}\$?\d+(?![\w(])|[A-Za-z_][\w.]*|<=|>=|<>|\S/gi,
      ) ?? []
    let at = 0
    const take = (token) => tokens[at] === token && !!++at
    const binary = (next, ops) => () => {
      let left = next()
      while (ops.includes(tokens[at])) {
        const op = tokens[at++]
        const [a, b] = [left, next()]
        left = { get: () => arithmetic(op, a, b) }
      }
      return left
    }
    const atom = () => {
      const token = tokens[at++]
      if (token === undefined) return fail('#ERROR!')
      if (token === '(') {
        const inner = compared()
        if (!take(')')) fail('#ERROR!')
        return { get: inner.get }
      }
      if (token[0] === '#') return { get: () => fail(token.toUpperCase()) }
      if (token[0] === '"' && token.length > 1) {
        const value = { v: token.slice(1, -1).replace(/""/g, '"') }
        return { get: () => value }
      }
      if (/^[\d.]/.test(token) && token !== '.') {
        const value = { v: Number(token) }
        return { get: () => value }
      }
      const ref = cell(token)
      if (ref) {
        const [r, c] = ref
        if (tokens[at] !== ':') return { rect: { r1: r, c1: c, r2: r, c2: c }, get: () => read(r, c) }
        const end = cell(tokens[at + 1] ?? '')
        if (!end) return fail('#ERROR!')
        at += 2
        const rect = { r1: Math.min(r, end[0]), c1: Math.min(c, end[1]), r2: Math.max(r, end[0]), c2: Math.max(c, end[1]) }
        // A whole range only makes sense inside a function.
        return { rect, get: () => (rect.r1 === rect.r2 && rect.c1 === rect.c2 ? read(r, c) : fail('#VALUE!')) }
      }
      if (/^[A-Za-z_]/.test(token)) {
        const name = token.toUpperCase()
        if (take('(')) {
          const args = []
          if (!take(')')) {
            do args.push(compared())
            while (take(',') || take(';'))
            if (!take(')')) fail('#ERROR!')
          }
          return { get: () => call(name, args) }
        }
        if (name === 'TRUE' || name === 'FALSE') return { get: () => ({ v: name === 'TRUE' }) }
        return fail('#NAME?')
      }
      return fail('#ERROR!')
    }
    const percent = () => {
      let node = atom()
      while (take('%')) {
        const inner = node
        node = { get: () => ({ v: toNumber(inner.get()) / 100 }) }
      }
      return node
    }
    const signed = () => {
      if (take('+')) return signed()
      if (!take('-')) return percent()
      const inner = signed()
      return {
        get: () => {
          const x = inner.get()
          return { v: -toNumber(x), f: x.f }
        },
      }
    }
    const power = binary(signed, ['^'])
    const product = binary(power, ['*', '/'])
    const total = binary(product, ['+', '-'])
    const joined = binary(total, ['&'])
    const compared = binary(joined, ['=', '<>', '<', '>', '<=', '>='])
    const node = compared()
    if (at < tokens.length) fail('#ERROR!')
    return node
  }

  return rows.map((row, r) =>
    row.map((raw, c) => {
      try {
        const value = read(r, c)
        if (value.v === null) return { text: '', value: null, kind: 'empty' }
        const text = isFormula(raw) ? toText(value) : raw
        return typeof value.v === 'number'
          ? { text, value: value.v, kind: text[0] === '#' ? 'error' : 'number' }
          : { text, value: String(value.v), kind: 'text' }
      } catch (error) {
        return { text: error instanceof FormulaError ? error.code : '#ERROR!', value: null, kind: 'error' }
      }
    }),
  )
}

const isFormula = (raw) => raw.length > 1 && raw[0] === '='

function cell(token) {
  const match = /^\$?([A-Za-z]{1,3})\$?([1-9]\d{0,5})$/.exec(token)
  return match && [Number(match[2]) - 1, colIndex(match[1])]
}

// ---------- grid ----------
const TOTALS = [
  ['SUM', 'Sum'],
  ['AVERAGE', 'Average'],
  ['COUNT', 'Count'],
  ['MIN', 'Min'],
  ['MAX', 'Max'],
]

// Copied cells keep their formulas when pasted back into any sheet.
let copied = null

const blankRow = (rows, r) => rows[r].every((cell) => !cell || isFormula(cell))

// A row that only repeats the formulas above it stays blank until it is used.
function compute(rows) {
  const end = bodyEnd(rows)
  return evaluateSheet(rows).map((row, r) =>
    r < 2 || r >= end || !blankRow(rows, r)
      ? row
      : row.map((cell, c) =>
          (cell.value === 0 || cell.kind === 'error') && rows[r][c] === shiftFormula(rows[r - 1][c], 1, 0)
            ? { text: '', value: null, kind: 'empty' }
            : cell,
        ),
  )
}

function paintCell(td, cell) {
  if (td.textContent !== cell.text) td.textContent = cell.text
  td.classList.toggle('is-number', cell.kind === 'number')
  td.classList.toggle('is-error', cell.kind === 'error')
}

// A header lines up with the numbers below it.
function alignHeader(header, cells) {
  header.forEach((th, c) => {
    const body = cells
      .slice(1)
      .map((row) => row[c].kind)
      .filter((kind) => kind !== 'empty')
    th.classList.toggle('is-number', body.length > 0 && body.filter((kind) => kind === 'number').length * 2 > body.length)
  })
}

// Reading views show the values only.
function renderSheet(host, source) {
  const rows = parseSheet(source)
  const cells = compute(rows)
  const total = totalRow(rows)
  const table = document.createElement('table')
  table.className = 'bn-sheet-table'
  cells.forEach((row, r) => {
    const tr = table.insertRow()
    tr.classList.toggle('is-header', r === 0)
    tr.classList.toggle('is-total', r === total)
    for (const cell of row) {
      const td = document.createElement(r ? 'td' : 'th')
      paintCell(td, cell)
      tr.append(td)
    }
  })
  alignHeader([...table.rows[0].cells], cells)
  host.classList.add('bn-sheet')
  host.append(table)
}

function mountSheet(host, source, context) {
  let rows = parseSheet(source)
  let cells = compute(rows)
  let at = { r: 0, c: 0 }
  // The other corner of the selection.
  let from = { ...at }
  // Enter returns to the column where a run of Tabs began.
  let home = 0
  let editing = false
  // Typing over a cell lets the arrow keys commit it.
  let quick = false
  let dragging = false
  let picked = null
  let pending = ''
  let destroyed = false
  let grid = []

  host.className = 'bn-sheet is-block'
  const scroller = document.createElement('div')
  scroller.className = 'bn-sheet-scroll'
  const table = document.createElement('table')
  table.className = 'bn-sheet-table is-editable'
  // One input sits over the current cell. It always holds the cell's text, so
  // typing replaces it natively, including with an IME.
  const input = document.createElement('input')
  input.className = 'bn-sheet-input'
  input.type = 'text'
  input.tabIndex = -1
  input.autocomplete = 'off'
  input.spellcheck = false
  input.setAttribute('autocapitalize', 'off')
  scroller.append(table, input)
  const bar = document.createElement('div')
  bar.className = 'bn-sheet-bar'
  host.append(scroller, bar)

  const rect = () => ({
    r1: Math.min(at.r, from.r),
    c1: Math.min(at.c, from.c),
    r2: Math.max(at.r, from.r),
    c2: Math.max(at.c, from.c),
  })
  const clamp = ({ r, c }) => ({
    r: Math.max(0, Math.min(rows.length - 1, r)),
    c: Math.max(0, Math.min(rows[0].length - 1, c)),
  })
  const active = () => document.activeElement === input

  const build = () => {
    const letters = document.createElement('tr')
    letters.className = 'bn-sheet-letters'
    letters.append(document.createElement('th'))
    rows[0].forEach((_, c) => {
      const th = document.createElement('th')
      th.textContent = colName(c)
      th.dataset.col = String(c)
      letters.append(th)
    })
    grid = rows.map((row, r) =>
      row.map((_, c) => {
        const td = document.createElement(r ? 'td' : 'th')
        td.dataset.r = String(r)
        td.dataset.c = String(c)
        return td
      }),
    )
    table.replaceChildren(
      letters,
      ...grid.map((tds, r) => {
        const tr = document.createElement('tr')
        const number = document.createElement('th')
        number.className = 'bn-sheet-number'
        number.dataset.row = String(r)
        number.textContent = String(r + 1)
        tr.append(number, ...tds)
        return tr
      }),
    )
  }

  const render = () => {
    if (grid.length !== rows.length || grid[0].length !== rows[0].length) build()
    const total = totalRow(rows)
    grid.forEach((tds, r) => {
      tds.forEach((td, c) => paintCell(td, cells[r][c]))
      const tr = tds[0].parentElement
      tr.classList.toggle('is-header', r === 0)
      tr.classList.toggle('is-total', r === total)
    })
    alignHeader(grid[0], cells)
    select()
  }

  const place = () => {
    const td = grid[at.r][at.c]
    input.style.transform = `translate(${table.offsetLeft + td.offsetLeft}px, ${table.offsetTop + td.offsetTop}px)`
    input.style.height = td.offsetHeight + 'px'
    input.style.width = td.offsetWidth + 'px'
    // A long formula may cover the cells to its right.
    if (editing && input.scrollWidth > td.offsetWidth) input.style.width = Math.min(480, input.scrollWidth + 16) + 'px'
  }

  function select() {
    at = clamp(at)
    from = clamp(from)
    const { r1, c1, r2, c2 } = rect()
    const many = r1 !== r2 || c1 !== c2
    grid.forEach((tds, r) =>
      tds.forEach((td, c) => td.classList.toggle('is-selected', many && r >= r1 && r <= r2 && c >= c1 && c <= c2)),
    )
    host.classList.toggle('is-editing', editing)
    input.classList.toggle('is-number', !editing && cells[at.r][at.c].kind === 'number')
    input.setAttribute('aria-label', `Cell ${cellName(at.r, at.c)}`)
    if (!editing) {
      input.value = rows[at.r][at.c]
      if (active()) input.select()
    }
    place()
    updateBar()
  }

  const reveal = () => grid[at.r][at.c].scrollIntoView?.({ block: 'nearest', inline: 'nearest' })

  const move = (r, c, extend = false) => {
    at = clamp({ r, c })
    if (!extend) from = { ...at }
    select()
    reveal()
  }

  // The note calls update() while it applies the change, which redraws the grid.
  const save = (next) => {
    if (next !== rows) context.change(formatSheet(next))
  }

  /** The rows with the text being typed, ending the edit. */
  const finish = () => {
    if (!editing) return rows
    editing = false
    picked = null
    const value = input.value.trim()
    if (value === rows[at.r][at.c]) return rows
    return rows.map((row, r) => (r === at.r ? row.map((cell, c) => (c === at.c ? value : cell)) : row))
  }

  const edit = (value = rows[at.r][at.c], fast = false) => {
    from = { ...at }
    editing = true
    quick = fast
    picked = null
    context.setVim('insert')
    input.value = value
    input.setSelectionRange(value.length, value.length)
    select()
  }

  // A new row at the end repeats the formulas above it.
  const addRow = (source, r) => {
    const next = insertRow(source, r)
    if (r > 1 && r === bodyEnd(source)) {
      next[r] = next[r - 1].map((cell) => (isFormula(cell) ? shiftFormula(cell, 1, 0) : ''))
    }
    return next
  }

  const removeRows = (source, r, count) => {
    // Totals need at least one row to add up.
    const end = bodyEnd(source)
    if (end < source.length && r <= 1 && r + count >= end && r + count < source.length) {
      return source.map((row, i) => (i >= r && i < r + count ? row.map(() => '') : row))
    }
    return deleteRows(source, r, count)
  }

  const leave = (direction) => {
    save(finish())
    context.leave(direction)
  }

  const enter = (back) => {
    if (back) {
      save(finish())
      move(at.r - 1, home)
      return
    }
    const next = finish()
    const last = at.r === bodyEnd(next) - 1
    if (at.r >= bodyEnd(next)) {
      save(next)
      context.leave('down')
    } else if (last && at.r > 0 && blankRow(next, at.r)) {
      // Enter on an empty last row leaves the sheet, like it leaves a list.
      save(at.r > 1 ? removeRows(next, at.r, 1) : next)
      context.leave('down')
    } else {
      const { r } = at
      save(last ? addRow(next, r + 1) : next)
      move(r + 1, home)
    }
  }

  const tab = (back) => {
    const start = home
    const { r, c } = at
    const next = finish()
    const width = next[0].length
    if (back) {
      save(next)
      if (c > 0) move(r, c - 1)
      else if (r > 0) move(r - 1, width - 1)
    } else if (c + 1 < width) {
      save(next)
      move(r, c + 1)
    } else if (r === 0 && next[0][c]) {
      save(insertCol(next, width))
      move(0, width)
    } else if (r === bodyEnd(next) - 1 && r > 0 && !blankRow(next, r)) {
      save(addRow(next, r + 1))
      move(r + 1, 0)
    } else {
      save(next)
      if (r + 1 < rows.length) move(r + 1, 0)
      else select()
    }
    home = at.r === r ? Math.min(start, at.c) : at.c
  }

  const clear = () => {
    const { r1, c1, r2, c2 } = rect()
    if (rows.every((row) => row.every((cell) => !cell))) return context.remove()
    save(rows.map((row, r) => (r < r1 || r > r2 ? row : row.map((cell, c) => (c < c1 || c > c2 ? cell : '')))))
    select()
  }

  const lastUsed = () => {
    let r = bodyEnd(rows) - 1
    while (r > 1 && blankRow(rows, r)) r--
    return r
  }

  const fillDown = (to) => {
    const { r1, c1, c2 } = rect()
    save(
      rows.map((row, r) =>
        r <= r1 || r > to ? row : row.map((cell, c) => (c < c1 || c > c2 ? cell : shiftFormula(rows[r1][c], r - r1, 0))),
      ),
    )
  }

  const copy = () => {
    const { r1, c1, r2, c2 } = rect()
    const cut = (source) => source.slice(r1, r2 + 1).map((row) => row.slice(c1, c2 + 1))
    const text = formatTsv(cut(cells).map((row) => row.map((cell) => cell.text)))
    copied = { text, rows: cut(rows), r: r1, c: c1 }
    return text
  }

  const paste = (text) => {
    const clip = text.replace(/\r\n?/g, '\n').replace(/\n$/, '')
    if (!clip) return
    const own = copied?.text === clip ? copied : null
    const block = own?.rows ?? parseClipboard(clip)
    const area = rect()
    const { r1, c1 } = area
    // One cell fills the whole selection.
    const single = block.length === 1 && block[0].length === 1
    const height = single ? area.r2 - r1 + 1 : block.length
    const width = single ? area.c2 - c1 + 1 : block[0].length
    let next = rows
    while (next[0].length < c1 + width) next = insertCol(next, next[0].length)
    const total = totalRow(next)
    // New rows go above the totals.
    if (total < 0 || r1 < total) while (bodyEnd(next) < r1 + height) next = insertRow(next, bodyEnd(next))
    else while (next.length < r1 + height) next = insertRow(next, next.length)
    next = next.map((row) => [...row])
    for (let r = 0; r < height; r++) {
      for (let c = 0; c < width; c++) {
        const cell = block[single ? 0 : r][single ? 0 : c]
        next[r1 + r][c1 + c] = own
          ? shiftFormula(cell, r1 + r - own.r - (single ? 0 : r), c1 + c - own.c - (single ? 0 : c))
          : cell
      }
    }
    save(next)
    from = { r: r1, c: c1 }
    move(r1 + height - 1, c1 + width - 1, true)
  }

  const setTotals = () => {
    const total = totalRow(rows)
    if (total >= 0) return save(deleteRows(rows, total, 1))
    let base = rows
    while (base.length > 2 && base[base.length - 1].every((cell) => !cell)) base = base.slice(0, -1)
    if (base.length < 2) base = insertRow(base, 1)
    const columns = base[0].map((_, c) => {
      const kinds = cells.slice(1).map((row) => row[c].kind)
      return kinds.includes('number') && !kinds.includes('text')
    })
    if (!columns.includes(true)) columns[at.c] = true
    const formula = (c) => `=SUM(${colName(c)}2:${colName(c)}${base.length})`
    save([...base, columns.map((sum, c) => (sum ? formula(c) : c === 0 ? 'Total' : ''))])
  }

  const setTotal = (name) => {
    const total = totalRow(rows)
    if (total < 0) return
    const value = `=${name}(${colName(at.c)}2:${colName(at.c)}${total})`
    save(rows.map((row, r) => (r === total ? row.map((cell, c) => (c === at.c ? value : cell)) : row)))
  }

  const sort = (descending) =>
    save(
      sortRows(
        rows,
        cells.map((row) => row[at.c].value),
        descending,
      ),
    )

  const buttons = []
  const button = (label, title, run, rule = {}) => {
    const el = document.createElement('button')
    el.type = 'button'
    el.tabIndex = -1
    el.className = 'bn-sheet-action' + (rule.danger ? ' is-danger' : '')
    el.textContent = label
    el.title = title
    el.setAttribute('aria-label', title)
    el.onclick = () => {
      save(finish())
      run()
      select()
    }
    bar.append(el)
    buttons.push({ el, ...rule })
    return el
  }
  const separator = () => {
    const el = document.createElement('span')
    el.className = 'bn-sheet-separator'
    bar.append(el)
  }
  const inTotal = () => at.r === totalRow(rows)
  button('+ Row', 'Add a row below', () => {
    const r = Math.min(rect().r2 + 1, bodyEnd(rows))
    save(addRow(rows, r))
    move(r, at.c)
  })
  button(
    '− Row',
    'Delete the selected rows',
    () => {
      const { r1, r2 } = rect()
      save(removeRows(rows, r1, r2 - r1 + 1))
      move(r1, at.c)
    },
    { danger: true, off: () => rows.length < 2 },
  )
  button('+ Col', 'Add a column to the right', () => {
    const c = rect().c2 + 1
    save(insertCol(rows, c))
    move(at.r, c)
  })
  button(
    '− Col',
    'Delete the selected columns',
    () => {
      const { c1, c2 } = rect()
      save(deleteCols(rows, c1, c2 - c1 + 1))
      move(at.r, c1)
    },
    { danger: true, off: () => rows[0].length < 2 },
  )
  separator()
  button('Sort ↑', 'Sort by this column, smallest first', () => sort(false), { show: () => !inTotal() })
  button('Sort ↓', 'Sort by this column, largest first', () => sort(true), { show: () => !inTotal() })
  button('Fill ↓', 'Repeat this formula in the rows below', () => fillDown(lastUsed()), {
    show: () => isFormula(rows[at.r][at.c]) && at.r > 0 && at.r < lastUsed(),
  })
  for (const [name, label] of TOTALS) button(label, `${label} of this column`, () => setTotal(name), { show: inTotal })
  separator()
  const totalButton = button('Total', 'Add or remove a total row', setTotals)
  button('Delete', 'Delete this sheet', () => context.remove(), { danger: true }).classList.add('bn-sheet-delete')

  function updateBar() {
    for (const { el, show, off } of buttons) {
      if (show) el.hidden = !show()
      if (off) el.disabled = off()
    }
    totalButton.setAttribute('aria-pressed', String(totalRow(rows) >= 0))
  }

  // Vim keys while a cell is selected. Numbers, = and - start typing instead.
  const vimKey = (key) => {
    const chord = pending + key
    pending = ''
    switch (chord) {
      case 'h':
        move(at.r, at.c - 1)
        break
      case 'l':
        move(at.r, at.c + 1)
        break
      case 'j':
        if (at.r + 1 < rows.length) move(at.r + 1, at.c)
        else leave('down')
        break
      case 'k':
        if (at.r > 0) move(at.r - 1, at.c)
        else leave('up')
        break
      case 'w':
        move(at.r, at.c + 1)
        break
      case 'b':
        move(at.r, at.c - 1)
        break
      case '0':
      case '^':
        move(at.r, 0)
        break
      case '$':
        move(at.r, rows[0].length - 1)
        break
      case 'gg':
        move(0, at.c)
        break
      case 'G':
        move(rows.length - 1, at.c)
        break
      case 'i':
      case 'a':
      case 'A':
      case 'I':
        edit()
        break
      case 'c':
      case 's':
        edit('')
        break
      case 'x':
        clear()
        break
      case 'y':
        void navigator.clipboard?.writeText(copy()).catch(() => {})
        break
      case 'p':
        if (copied) paste(copied.text)
        break
      case 'u':
        context.undo()
        break
      case 'o':
      case 'O': {
        const r = chord === 'O' ? Math.max(1, at.r) : Math.min(at.r + 1, bodyEnd(rows))
        save(addRow(rows, r))
        move(r, 0)
        edit()
        break
      }
      case 'dd': {
        const { r1, r2 } = rect()
        save(removeRows(rows, r1, r2 - r1 + 1))
        move(r1, at.c)
        break
      }
      case 'd':
      case 'g':
        pending = chord
        break
      default:
        return !/^[\d=+\-.$€£¥₫"]$/.test(key)
    }
    return true
  }

  input.addEventListener('keydown', (event) => {
    if (event.isComposing || event.key === 'Unidentified') return
    const { key, shiftKey } = event
    const mod = event.metaKey || event.ctrlKey
    const take = () => {
      event.preventDefault()
      event.stopPropagation()
    }
    const arrow = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[key]
    if (key === 'Tab' && !mod) {
      take()
      return tab(shiftKey)
    }
    if (editing) {
      if (key === 'Enter') {
        take()
        enter(shiftKey)
      } else if (key === 'Escape') {
        take()
        // Escape ends insert mode in Vim, so it must not throw text away.
        if (context.vim()) save(finish())
        editing = false
        context.setVim('normal')
        select()
      } else if (arrow && !mod && !shiftKey && !event.altKey && !input.value.startsWith('=') && (quick || arrow[0])) {
        take()
        save(finish())
        const r = at.r + arrow[0]
        if (r < 0 || r >= rows.length) context.leave(r < 0 ? 'up' : 'down')
        else move(r, at.c + arrow[1])
      }
      return
    }
    if (mod) {
      const k = key.toLowerCase()
      if (k === 'z' || k === 'y' || (k === 'r' && event.ctrlKey && context.vim() === 'normal')) {
        take()
        if (k === 'z' && !shiftKey) context.undo()
        else context.redo()
      } else if (k === 'a') {
        take()
        from = { r: 0, c: 0 }
        at = { r: rows.length - 1, c: rows[0].length - 1 }
        select()
      } else if (k === 'd') {
        take()
        fillDown(rect().r2)
      } else if (arrow) {
        take()
        move(
          arrow[0] ? (arrow[0] < 0 ? 0 : rows.length - 1) : at.r,
          arrow[1] ? (arrow[1] < 0 ? 0 : rows[0].length - 1) : at.c,
          shiftKey,
        )
      }
      return
    }
    if (event.altKey) return
    if (arrow) {
      take()
      pending = ''
      const r = at.r + arrow[0]
      if (!shiftKey && (r < 0 || r >= rows.length)) return leave(r < 0 ? 'up' : 'down')
      move(r, at.c + arrow[1], shiftKey)
      home = at.c
    } else if (key === 'Enter' || key === 'F2') {
      take()
      const last = at.r === bodyEnd(rows) - 1 && at.r > 0
      if (key === 'Enter' && last && blankRow(rows, at.r)) enter(false)
      else edit()
    } else if (key === 'Escape') {
      take()
      if (context.vim() === 'insert') context.setVim('normal')
      else leave('down')
    } else if (key === 'Backspace' || key === 'Delete') {
      take()
      clear()
    } else if (key === 'Home' || key === 'End') {
      take()
      move(at.r, key === 'Home' ? 0 : rows[0].length - 1, shiftKey)
    } else if (key.length === 1 && context.vim() === 'normal' && vimKey(key)) take()
  })

  input.addEventListener('input', () => {
    picked = null
    if (!editing) {
      // The browser already replaced the selected text with what was typed.
      editing = true
      quick = true
      from = { ...at }
      context.setVim('insert')
      select()
    } else place()
  })
  input.addEventListener('copy', (event) => {
    if (editing) return
    event.preventDefault()
    event.clipboardData?.setData('text/plain', copy())
  })
  input.addEventListener('cut', (event) => {
    if (editing) return
    event.preventDefault()
    event.clipboardData?.setData('text/plain', copy())
    clear()
  })
  input.addEventListener('paste', (event) => {
    if (editing) return
    event.preventDefault()
    paste(event.clipboardData?.getData('text/plain') ?? '')
  })
  input.addEventListener('focus', () => {
    host.classList.add('is-active')
    select()
  })
  input.addEventListener('blur', () => {
    // Switching windows keeps the input focused and the edit open.
    if (destroyed || active()) return
    dragging = false
    pending = ''
    save(finish())
    from = { ...at }
    host.classList.remove('is-active')
    select()
  })

  const grab = () => {
    if (!active()) input.focus({ preventScroll: true })
  }
  const cellAt = (target) => {
    const td = target instanceof Element ? target.closest('[data-r]') : null
    return td && { r: Number(td.dataset.r), c: Number(td.dataset.c) }
  }

  // Clicking cells while a formula expects a value writes their names.
  const pick = (cell, extend) => {
    const caret = input.selectionStart ?? input.value.length
    const before = input.value.slice(0, caret)
    if (!picked || caret !== picked.end) {
      if (extend || !input.value.startsWith('=') || !/[=(,;+\-*/^&<>:]\s*$/.test(before)) return false
      picked = { start: caret, end: caret, ...cell }
    } else if (!extend) Object.assign(picked, cell)
    const [r1, r2] = [picked.r, cell.r].sort((a, b) => a - b)
    const [c1, c2] = [picked.c, cell.c].sort((a, b) => a - b)
    const name = cellName(r1, c1) + (r1 === r2 && c1 === c2 ? '' : ':' + cellName(r2, c2))
    input.setRangeText(name, picked.start, picked.end, 'end')
    picked.end = picked.start + name.length
    place()
    return true
  }

  table.addEventListener('mousedown', (event) => {
    if (event.button) return
    event.preventDefault()
    const target = event.target
    const cell = cellAt(target)
    if (cell && editing && pick(cell, false)) {
      dragging = true
      return
    }
    const { col, row } = target.dataset
    if (!cell && col === undefined && row === undefined) return
    save(finish())
    grab()
    if (cell) {
      dragging = true
      move(cell.r, cell.c, event.shiftKey)
      home = at.c
    } else {
      from = clamp({ r: Number(row ?? rows.length - 1), c: Number(col ?? rows[0].length - 1) })
      at = clamp({ r: Number(row ?? 0), c: Number(col ?? 0) })
      select()
    }
  })
  const drag = (event) => {
    if (!dragging) return
    if (!event.buttons) {
      dragging = false
      return
    }
    // The input covers a cell, so look below it.
    const under = document.elementsFromPoint?.(event.clientX, event.clientY).find((el) => table.contains(el))
    const cell = cellAt(under ?? null)
    if (!cell) return
    if (editing) pick(cell, true)
    else if (cell.r !== at.r || cell.c !== at.c) {
      at = cell
      select()
    }
  }
  scroller.addEventListener('mousemove', drag)
  input.addEventListener('mousedown', (event) => {
    if (editing || event.button) return
    // A second tap or a double-click on a cell edits it.
    event.preventDefault()
    if (event.detail > 1 || window.matchMedia?.('(pointer: coarse)').matches) edit()
    else {
      dragging = true
      if (!event.shiftKey) from = { ...at }
      select()
    }
  })
  bar.addEventListener('mousedown', (event) => event.preventDefault())
  const resized = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place)
  resized?.observe(table)

  render()
  return {
    update(text) {
      rows = parseSheet(text)
      cells = compute(rows)
      render()
    },
    focus(where) {
      at = clamp({ r: where === 'start' ? 0 : rows.length - 1, c: 0 })
      from = { ...at }
      home = 0
      grab()
      select()
      reveal()
    },
    destroy() {
      resized?.disconnect()
      destroyed = true
      const last = finish()
      // The editor is drawing right now. Save text left in the cell afterwards.
      if (last !== rows) queueMicrotask(() => context.change(formatSheet(last)))
    },
  }
}

export default {
  kind: 'plugin',
  id: ID,
  name: 'Sheet',
  description:
    'A small spreadsheet inside your note. Type /sheet for formulas, totals, sorting and pasting from Excel or Google Sheets.',
  version: '1.0.0',
  apiVersion: 3,

  activate(ctx) {
    ctx.addStyle(CSS)
    ctx.registerCodeBlockRenderer('sheet', renderSheet)
    ctx.registerBlockWidget('sheet', mountSheet)
    ctx.registerCommand({
      id: ID + '.insert',
      title: 'Sheet',
      description: 'Small spreadsheet with formulas',
      slashTrigger: 'sheet',
      keywords: ['spreadsheet', 'formula', 'sum', 'budget', 'csv', 'excel'],
      hint: '=',
      execute(editor) {
        const block = '```sheet\n,,\n,,\n,,\n```\n'
        // A fence must start its own line.
        if (ctx.editor.getCursor().col > 0) editor.insertBlockText('\n' + block, 1, 0)
        else editor.insertBlockText(block, 0, 0)
      },
    })
  },
}
