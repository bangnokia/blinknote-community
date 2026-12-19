// Activity Graph: a calm writing dashboard for Blink Note.
// An "Activity" page with stat tiles, a year heatmap, a day drill-down and a
// twelve-week trend, plus a compact ```activity block for notes.
// Notes created or edited per day are derived from the vault for all history.
// Words written are counted on this device as you type, from the day the
// plugin was installed.

const ID = 'community.activity-graph'
const VIEW = 'activity'
const KEEP_DAYS = 400
const KEEP_IDS_DAYS = 200
const MAX_IDS = 60
const STORE_KEY = 'data'
const IDS_KEY = 'touched'
const SINCE_KEY = 'since'
const PREFS_KEY = 'prefs'
const SVG_NS = 'http://www.w3.org/2000/svg'

// ---------- dates ----------
const pad = (n) => (n < 10 ? '0' : '') + n
const keyOf = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
const dateOf = (k) => {
  const p = k.split('-')
  return new Date(+p[0], +p[1] - 1, +p[2])
}
// Calendar arithmetic through the Date constructor stays correct across DST.
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
const startOfToday = () => {
  const n = new Date()
  return new Date(n.getFullYear(), n.getMonth(), n.getDate())
}
const todayKey = () => keyOf(new Date())
const dayNum = (k) => {
  const p = k.split('-')
  return Math.round(Date.UTC(+p[0], +p[1] - 1, +p[2]) / 86400000)
}
const KEY_RE = /^\d{4}-\d{2}-\d{2}$/

function weekStartDay() {
  try {
    const loc = new Intl.Locale((navigator.languages && navigator.languages[0]) || navigator.language || 'en')
    const info = typeof loc.getWeekInfo === 'function' ? loc.getWeekInfo() : loc.weekInfo
    if (info && info.firstDay) return info.firstDay % 7
  } catch (e) { /* older engines */ }
  return 1
}

// ---------- words ----------
const CJK = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/g
const WORDISH = /[0-9A-Za-z\u00aa-\u02ff\u0370-\u1fff\u2c00-\u2dff\ua640-\uffef]/
function countWords(text) {
  if (!text) return 0
  let n = 0
  const cjk = text.match(CJK)
  if (cjk) n += cjk.length
  const parts = (cjk ? text.replace(CJK, ' ') : text).split(/\s+/)
  for (let i = 0; i < parts.length; i++) if (parts[i] && WORDISH.test(parts[i])) n++
  return n
}

// ---------- formatting ----------
const make = (fn, fallback) => {
  try { return fn() } catch (e) { return fallback }
}
const NF = make(() => new Intl.NumberFormat(), null)
const CF = make(() => new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }), null)
const fmt = (n) => (NF ? NF.format(n) : String(n))
const compact = (n) => (n < 10000 ? fmt(n) : CF ? CF.format(n) : fmt(n))
const dtf = (opts) => make(() => new Intl.DateTimeFormat(undefined, opts), null)
const F_LONG = dtf({ weekday: 'long', month: 'long', day: 'numeric' })
const F_LONG_Y = dtf({ weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
const F_SHORT = dtf({ weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
const F_MD = dtf({ month: 'short', day: 'numeric' })
const F_MDY = dtf({ month: 'short', day: 'numeric', year: 'numeric' })
const F_MON = dtf({ month: 'short' })
const F_WD = dtf({ weekday: 'short' })
const F_WD_LONG = dtf({ weekday: 'long' })
const F_TIME = dtf({ hour: 'numeric', minute: '2-digit' })
const df = (f, d) => (f ? f.format(d) : keyOf(d))
const longDate = (d) => df(d.getFullYear() === new Date().getFullYear() ? F_LONG : F_LONG_Y, d)
const plural = (n, one, many) => fmt(n) + ' ' + (n === 1 ? one : many)

function el(tag, cls, text) {
  const node = document.createElement(tag)
  if (cls) node.className = cls
  if (text != null) node.textContent = text
  return node
}
function svg(w, h, paths, cls) {
  const s = document.createElementNS(SVG_NS, 'svg')
  s.setAttribute('viewBox', '0 0 ' + w + ' ' + h)
  s.setAttribute('width', String(w))
  s.setAttribute('height', String(h))
  s.setAttribute('aria-hidden', 'true')
  s.setAttribute('focusable', 'false')
  if (cls) s.setAttribute('class', cls)
  for (let i = 0; i < paths.length; i++) {
    const p = document.createElementNS(SVG_NS, paths[i][0])
    const attrs = paths[i][1]
    for (const k in attrs) p.setAttribute(k, attrs[k])
    s.appendChild(p)
  }
  return s
}
const chevron = () => svg(16, 16, [['path', { d: 'M6 3.5 10.5 8 6 12.5', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.5', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }]], 'bnact-chev')
const glyph = () => svg(14, 14, [
  ['rect', { x: '1', y: '1', width: '5', height: '5', rx: '1.2', fill: 'currentColor', opacity: '0.35' }],
  ['rect', { x: '8', y: '1', width: '5', height: '5', rx: '1.2', fill: 'currentColor', opacity: '0.7' }],
  ['rect', { x: '1', y: '8', width: '5', height: '5', rx: '1.2', fill: 'currentColor', opacity: '0.7' }],
  ['rect', { x: '8', y: '8', width: '5', height: '5', rx: '1.2', fill: 'currentColor' }],
])

function parseOptions(source) {
  const opts = { weeks: 53, metric: 'notes', start: -1 }
  const lines = String(source || '').split('\n')
  for (let i = 0; i < lines.length; i++) {
    const m = /^\s*([A-Za-z]+)\s*[:=]\s*(.+?)\s*$/.exec(lines[i])
    if (!m) continue
    const key = m[1].toLowerCase()
    const val = m[2].toLowerCase()
    if (key === 'weeks') {
      const n = parseInt(val, 10)
      if (n > 0) opts.weeks = Math.max(4, Math.min(53, n))
    } else if (key === 'metric') {
      if (val.indexOf('note') === 0) opts.metric = 'notes'
      else if (val.indexOf('word') === 0) opts.metric = 'words'
    } else if (key === 'start' || key === 'weekstart') {
      if (val.indexOf('mon') === 0) opts.start = 1
      else if (val.indexOf('sun') === 0) opts.start = 0
    }
  }
  return opts
}

// Groups non-zero values into up to four steps and describes each step's range.
function makeScale(values) {
  const nz = []
  for (let i = 0; i < values.length; i++) if (values[i] > 0) nz.push(values[i])
  nz.sort((a, b) => a - b)
  if (!nz.length) return { level: () => 0, steps: [] }
  const max = nz[nz.length - 1]
  const cuts = []
  const distinct = []
  for (let i = 0; i < nz.length; i++) if (nz[i] !== distinct[distinct.length - 1]) distinct.push(nz[i])
  if (distinct.length <= 4) {
    for (let i = 0; i < distinct.length - 1; i++) cuts.push(distinct[i])
  } else {
    const ps = [0.25, 0.5, 0.75]
    for (let i = 0; i < ps.length; i++) {
      const v = nz[Math.floor(ps[i] * (nz.length - 1))]
      if (v < max && (!cuts.length || v > cuts[cuts.length - 1])) cuts.push(v)
    }
  }
  const n = cuts.length + 1
  const visual = (i) => (n === 1 ? 3 : Math.round(1 + (i * 3) / (n - 1)))
  const steps = []
  let lo = 1
  for (let i = 0; i < n; i++) {
    const hi = i < cuts.length ? cuts[i] : max
    const label = i === n - 1 && n > 1 && hi > lo ? compact(lo) + '+' : lo === hi ? compact(lo) : compact(lo) + '\u2013' + compact(hi)
    steps.push({ level: visual(i), label: label })
    lo = hi + 1
  }
  return {
    level: (v) => {
      if (!(v > 0)) return 0
      let i = 0
      while (i < cuts.length && v > cuts[i]) i++
      return visual(i)
    },
    steps: steps,
  }
}

const CSS = `
.bnact { --bnact-c: 12px; --bnact-g: 3px; color: var(--blinknote-text); font-size: var(--blinknote-text-base); line-height: 1.45; -webkit-text-size-adjust: 100%; }
.bnact *, .bnact *::before, .bnact *::after { box-sizing: border-box; }
.bnact button { font: inherit; color: inherit; margin: 0; }
.bnact .bnact-num { font-variant-numeric: tabular-nums; }

.bnact-top { display: flex; align-items: center; justify-content: space-between; gap: 12px 16px; flex-wrap: wrap; margin: 0 0 16px; }
.bnact-caption { margin: 0; color: var(--blinknote-text-muted); font-size: var(--blinknote-text-base); min-width: 0; }
.bnact-seg { display: inline-flex; flex-shrink: 0; padding: 2px; gap: 2px; border-radius: var(--blinknote-radius-sm); border: 1px solid var(--blinknote-border); }
.bnact-seg button { appearance: none; -webkit-appearance: none; border: 0; cursor: pointer; padding: 4px 12px; min-height: 28px; border-radius: var(--blinknote-radius-xs); background: transparent; color: var(--blinknote-text-muted); font-size: var(--blinknote-text-sm); font-weight: 500; }
.bnact-seg button:hover { color: var(--blinknote-text); }
.bnact-seg button[aria-pressed='true'] { background: var(--blinknote-item-hover); color: var(--blinknote-text); }
.bnact-seg button:focus-visible, .bnact-row:focus-visible, .bnact-link:focus-visible, .bnact-status:focus-visible { outline: 2px solid var(--blinknote-accent); outline-offset: 1px; }

.bnact-tiles { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); border: 1px solid var(--blinknote-border); border-radius: var(--blinknote-radius-lg); margin: 0 0 16px; overflow: hidden; }
.bnact-tile { padding: 14px 18px 15px; min-width: 0; border-left: 1px solid var(--blinknote-border); }
.bnact-tile:first-child { border-left: 0; }
.bnact-tile-label { margin: 0 0 4px; font-size: var(--blinknote-text-sm); color: var(--blinknote-text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bnact-tile-value { margin: 0; font-size: var(--blinknote-text-xl); font-weight: 500; letter-spacing: -0.01em; line-height: 1.2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-variant-numeric: tabular-nums; }
.bnact-tile-unit { margin-left: 5px; font-size: var(--blinknote-text-base); font-weight: 400; color: var(--blinknote-text-secondary); letter-spacing: 0; }
.bnact-tile-sub { margin: 3px 0 0; font-size: var(--blinknote-text-sm); color: var(--blinknote-text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-variant-numeric: tabular-nums; }

.bnact-card { border: 1px solid var(--blinknote-border); border-radius: var(--blinknote-radius-lg); padding: 16px 18px; min-width: 0; }
.bnact-card + .bnact-card, .bnact-cols { margin-top: 16px; }
.bnact-card-head { display: flex; align-items: baseline; justify-content: space-between; gap: 4px 12px; flex-wrap: wrap; margin: 0 0 12px; }
.bnact-card-title { margin: 0; font-size: var(--blinknote-text-base); font-weight: 600; color: var(--blinknote-text); }
.bnact-card-meta { font-size: var(--blinknote-text-sm); color: var(--blinknote-text-muted); font-variant-numeric: tabular-nums; }
.bnact-cols { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 16px; }
.bnact-cols > .bnact-card { margin-top: 0; }

.bnact-hm { position: relative; display: flex; align-items: flex-start; min-width: 0; }
.bnact-wd { flex-shrink: 0; display: grid; grid-template-rows: repeat(7, var(--bnact-c)); row-gap: var(--bnact-g); padding: calc(16px + var(--bnact-g)) 6px 0 0; font-size: var(--blinknote-text-xs); color: var(--blinknote-text-muted); user-select: none; -webkit-user-select: none; }
.bnact-wd span { line-height: var(--bnact-c); white-space: nowrap; }
.bnact-scroll { flex: 1; min-width: 0; overflow-x: auto; overflow-y: hidden; -webkit-overflow-scrolling: touch; scrollbar-width: thin; scrollbar-color: var(--blinknote-border) transparent; padding: 0 3px 4px 3px; margin: 0 -3px; }
.bnact-months { position: relative; height: 16px; margin-bottom: var(--bnact-g); font-size: var(--blinknote-text-xs); color: var(--blinknote-text-muted); user-select: none; -webkit-user-select: none; }
.bnact-months span { position: absolute; top: 0; line-height: 14px; white-space: nowrap; }
.bnact-grid { display: grid; grid-auto-flow: column; grid-template-rows: repeat(7, var(--bnact-c)); grid-auto-columns: var(--bnact-c); gap: var(--bnact-g); width: max-content; padding-top: 1px; }
.bnact-cell { appearance: none; -webkit-appearance: none; display: block; width: var(--bnact-c); height: var(--bnact-c); padding: 0; border: 0; border-radius: 3px; cursor: pointer; -webkit-tap-highlight-color: transparent; background: var(--blinknote-border-soft); background: color-mix(in srgb, var(--blinknote-text) 7%, var(--blinknote-bg)); }
.bnact-cell[data-l='1'] { background: var(--blinknote-accent-soft); background: color-mix(in srgb, var(--blinknote-accent) 30%, var(--blinknote-bg)); }
.bnact-cell[data-l='2'] { background: var(--blinknote-accent-soft); background: color-mix(in srgb, var(--blinknote-accent) 52%, var(--blinknote-bg)); }
.bnact-cell[data-l='3'] { background: var(--blinknote-accent); background: color-mix(in srgb, var(--blinknote-accent) 76%, var(--blinknote-bg)); }
.bnact-cell[data-l='4'] { background: var(--blinknote-accent); }
.bnact-cell[data-l='x'] { background: transparent; box-shadow: inset 0 0 0 1px var(--blinknote-border-soft); }
.bnact-cell.bnact-pad { visibility: hidden; pointer-events: none; }
.bnact-cell.bnact-today { box-shadow: inset 0 0 0 1px var(--blinknote-text-muted); }
.bnact-cell[aria-selected='true'] { outline: 2px solid var(--blinknote-text); outline-offset: 1px; position: relative; z-index: 1; }
.bnact-cell:focus { outline: 2px solid var(--blinknote-text); outline-offset: 1px; }
.bnact-cell:focus:not(:focus-visible):not([aria-selected='true']) { outline: none; }
.bnact-tip { position: absolute; z-index: 3; pointer-events: none; padding: 6px 9px; border-radius: var(--blinknote-radius-sm); background: var(--blinknote-text); color: var(--blinknote-bg); font-size: var(--blinknote-text-sm); line-height: 1.35; white-space: nowrap; font-variant-numeric: tabular-nums; }
.bnact-tip b { font-weight: 600; }
.bnact-tip[hidden] { display: none; }

.bnact-foot { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px 16px; margin-top: 12px; }
.bnact-hint { margin: 0; font-size: var(--blinknote-text-sm); color: var(--blinknote-text-muted); min-width: 0; }
.bnact-legend { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 10px; margin-left: auto; font-size: var(--blinknote-text-xs); color: var(--blinknote-text-muted); font-variant-numeric: tabular-nums; }
.bnact-legend span { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
.bnact-legend i { display: inline-block; width: 10px; height: 10px; border-radius: 2px; cursor: default; }

.bnact-day-title { display: flex; align-items: center; gap: 8px; margin: 0; font-size: var(--blinknote-text-base); font-weight: 600; }
.bnact-chip { padding: 1px 7px; border-radius: var(--blinknote-radius-pill); background: var(--blinknote-accent-soft); color: var(--blinknote-text); font-size: var(--blinknote-text-xs); font-weight: 500; }
.bnact-day-nums { display: flex; flex-wrap: wrap; gap: 4px 18px; margin: 10px 0 12px; }
.bnact-day-num { font-size: var(--blinknote-text-sm); color: var(--blinknote-text-muted); }
.bnact-day-num b { display: block; font-size: var(--blinknote-text-lg); font-weight: 500; color: var(--blinknote-text); font-variant-numeric: tabular-nums; line-height: 1.3; }
.bnact-list { list-style: none; margin: 0 -8px; padding: 0; }
.bnact-row { appearance: none; -webkit-appearance: none; display: flex; align-items: center; gap: 10px; width: 100%; min-height: 40px; padding: 6px 8px; border: 0; border-radius: var(--blinknote-radius-sm); background: transparent; text-align: left; cursor: pointer; }
.bnact-row:hover { background: var(--blinknote-item-hover); }
.bnact-row-main { flex: 1; min-width: 0; }
.bnact-row-title { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-size: var(--blinknote-text-base); color: var(--blinknote-text); }
.bnact-row-meta { display: block; font-size: var(--blinknote-text-sm); color: var(--blinknote-text-muted); font-variant-numeric: tabular-nums; }
.bnact-chev { flex-shrink: 0; color: var(--blinknote-text-faint); }
.bnact-empty { margin: 4px 0 0; color: var(--blinknote-text-muted); font-size: var(--blinknote-text-sm); }
.bnact-more { margin: 6px 0 0; font-size: var(--blinknote-text-sm); color: var(--blinknote-text-muted); }
.bnact .bnact-link, .bnact-link { appearance: none; -webkit-appearance: none; border: 0; padding: 0; background: transparent; cursor: pointer; color: var(--blinknote-accent); font-size: var(--blinknote-text-sm); font-weight: 500; }
.bnact-link:hover { text-decoration: underline; }

.bnact-bars { display: flex; align-items: flex-end; gap: 6px; height: 156px; padding: 0; margin: 0; list-style: none; }
.bnact-bar { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: center; height: 100%; }
.bnact-bar-val { font-size: var(--blinknote-text-xs); color: var(--blinknote-text-secondary); font-variant-numeric: tabular-nums; line-height: 14px; margin-bottom: 4px; white-space: nowrap; margin-top: auto; }
.bnact-bar-fill { width: 100%; max-width: 28px; border-radius: 3px 3px 0 0; background: color-mix(in srgb, var(--blinknote-accent) 45%, var(--blinknote-bg)); }
.bnact-bar.bnact-cur .bnact-bar-fill { background: var(--blinknote-accent); }
.bnact-bar.bnact-cur .bnact-bar-val { color: var(--blinknote-text); font-weight: 500; }
.bnact-bar.bnact-none .bnact-bar-val { color: var(--blinknote-text-faint); }
.bnact-axis { display: flex; gap: 6px; border-top: 1px solid var(--blinknote-border-strong); padding-top: 5px; margin: 0; list-style: none; }
.bnact-axis li { flex: 1; min-width: 0; text-align: center; font-size: var(--blinknote-text-xs); color: var(--blinknote-text-muted); white-space: nowrap; overflow: visible; }
.bnact-axis li.bnact-skip { visibility: hidden; }
.bnact-axis li:last-child { display: flex; justify-content: flex-end; }
.bnact-insight { margin: 14px 0 0; font-size: var(--blinknote-text-sm); color: var(--blinknote-text-secondary); }

.bnact-about { margin: 20px 2px 0; font-size: var(--blinknote-text-sm); color: var(--blinknote-text-muted); max-width: 680px; }

.bnact-page.bnact-mid .bnact-cols { grid-template-columns: minmax(0, 1fr); }
.bnact-page.bnact-narrow .bnact-tiles { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.bnact-page.bnact-narrow .bnact-tile:nth-child(3) { border-left: 0; }
.bnact-page.bnact-narrow .bnact-tile:nth-child(n+3) { border-top: 1px solid var(--blinknote-border); }
.bnact-page.bnact-narrow .bnact-tile { padding: 12px 14px 13px; }
.bnact-page.bnact-narrow .bnact-card { padding: 14px; }
.bnact-page.bnact-narrow .bnact-bars, .bnact-page.bnact-narrow .bnact-axis { gap: 4px; }
.bnact-page.bnact-narrow .bnact-top { margin-bottom: 12px; }

.bnact-block { --bnact-c: 12px; width: fit-content; max-width: 100%; margin: 4px 0; color: var(--blinknote-text-secondary); font-size: var(--blinknote-text-sm); }
.bnact-block .bnact-block-head { display: flex; align-items: baseline; flex-wrap: wrap; gap: 2px 14px; margin: 0 0 8px; }
.bnact-block .bnact-block-head b { font-weight: 600; color: var(--blinknote-text); font-variant-numeric: tabular-nums; }
.bnact-block .bnact-foot { margin-top: 6px; }
.bnact-block .bnact-detail { min-height: 18px; font-variant-numeric: tabular-nums; }
.bnact-block .bnact-detail b { font-weight: 600; color: var(--blinknote-text); }

.bnact-status { appearance: none; -webkit-appearance: none; display: inline-flex; align-items: center; gap: 5px; margin: 0 8px 0 0; padding: 0 4px; border: 0; border-radius: var(--blinknote-radius-xs); background: transparent; color: var(--blinknote-text-muted); font: inherit; font-size: var(--blinknote-text-sm); font-variant-numeric: tabular-nums; cursor: pointer; white-space: nowrap; }
.bnact-status:hover { color: var(--blinknote-text); background: var(--blinknote-item-hover); }
.bnact-status svg { color: var(--blinknote-accent); }

@media (any-pointer: coarse) {
  .bnact-seg button { min-height: 36px; padding: 0 16px; }
  .bnact-row { min-height: 48px; }
}
`

export default {
  kind: 'plugin',
  id: 'community.activity-graph',
  name: 'Activity Graph',
  description: 'A writing dashboard: streaks, a year heatmap of notes and words, each day\u2019s notes and your weekly rhythm.',
  version: '2.0.0',
  apiVersion: 2,

  activate(ctx) {
    // ---------- storage ----------
    // data: { v, d: { 'YYYY-MM-DD': [words, notesTouched] }, t/p: legacy touched sets, s: last catch-up ms }
    // touched: { 'YYYY-MM-DD': [noteId, ...] } notes edited each day on this device (from 2.0).
    const readJSON = (key) => {
      try { return JSON.parse(ctx.storage.get(key) || 'null') } catch (e) { return null }
    }
    const load = () => {
      let data = readJSON(STORE_KEY)
      if (!data || typeof data !== 'object' || data.v !== 1) data = { v: 1, d: {}, t: null, p: null, s: 0 }
      if (!data.d || typeof data.d !== 'object') data.d = {}
      return data
    }
    const loadIds = (data) => {
      let ids = readJSON(IDS_KEY)
      if (!ids || typeof ids !== 'object' || Array.isArray(ids)) ids = {}
      // Carry over 1.x touched sets so today's notes are not counted twice after upgrading.
      const legacy = [data && data.t, data && data.p]
      for (let i = 0; i < legacy.length; i++) {
        const s = legacy[i]
        if (s && typeof s.k === 'string' && Array.isArray(s.ids) && !ids[s.k]) ids[s.k] = s.ids.slice(0, MAX_IDS)
      }
      return ids
    }
    const prune = (data, ids) => {
      const cutoff = keyOf(addDays(startOfToday(), -KEEP_DAYS))
      const keys = Object.keys(data.d)
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i]
        const v = data.d[k]
        if (!KEY_RE.test(k) || k < cutoff || !Array.isArray(v) || (!(v[0] > 0) && !(v[1] > 0))) delete data.d[k]
      }
      const idCut = keyOf(addDays(startOfToday(), -KEEP_IDS_DAYS))
      const ik = Object.keys(ids)
      for (let i = 0; i < ik.length; i++) if (!KEY_RE.test(ik[i]) || ik[i] < idCut || !Array.isArray(ids[ik[i]])) delete ids[ik[i]]
    }
    const save = (data, ids) => {
      prune(data, ids)
      data.t = null
      data.p = null
      ctx.storage.set(STORE_KEY, JSON.stringify(data))
      ctx.storage.set(IDS_KEY, JSON.stringify(ids))
    }
    const bump = (data, k, words, notes) => {
      const row = data.d[k] || (data.d[k] = [0, 0])
      row[0] = Math.max(0, (row[0] | 0) + words)
      row[1] = Math.max(0, (row[1] | 0) + notes)
    }
    // A note counts once per day.
    const touch = (data, ids, k, id) => {
      const list = ids[k] || (ids[k] = [])
      if (list.indexOf(id) >= 0) return
      if (list.length < MAX_IDS) list.push(id)
      bump(data, k, 0, 1)
    }

    // Words are recorded from the first day this plugin ran on this device.
    let since = ctx.storage.get(SINCE_KEY)
    if (!since || !KEY_RE.test(since)) {
      since = todayKey()
      const old = load().d
      for (const k in old) if (KEY_RE.test(k) && old[k] && old[k][0] > 0 && k < since) since = k
      ctx.storage.set(SINCE_KEY, since)
    }

    // ---------- catch-up from note modification times ----------
    const catchUp = (data, ids) => {
      const notes = ctx.vault.listNotes()
      if (!notes || !notes.length) return false
      const from = data.s || 0
      const oldest = addDays(startOfToday(), -KEEP_DAYS).getTime()
      const now = Date.now()
      for (let i = 0; i < notes.length; i++) {
        const n = notes[i]
        if (!n || typeof n.updatedAt !== 'number' || n.updatedAt <= from || n.updatedAt < oldest || n.updatedAt > now + 60000) continue
        touch(data, ids, keyOf(new Date(n.updatedAt)), n.id)
      }
      data.s = now
      return true
    }

    // ---------- live tracking ----------
    const last = new Map() // noteId -> [words, length]
    let pend = { k: todayKey(), w: 0, ids: [] }
    let needCatchUp = true
    let flushTimer = null
    const listeners = new Set()
    let notifyTimer = null
    const notify = () => {
      if (notifyTimer) return
      notifyTimer = ctx.setTimeout(() => {
        notifyTimer = null
        listeners.forEach((fn) => { try { fn() } catch (e) { /* isolate */ } })
      }, 120)
    }

    const flush = () => {
      if (flushTimer) { flushTimer(); flushTimer = null }
      const hasPending = pend.w > 0 || pend.ids.length > 0
      if (!hasPending && !needCatchUp) return
      const data = load()
      const ids = loadIds(data)
      if (needCatchUp && catchUp(data, ids)) needCatchUp = false
      if (pend.w > 0) bump(data, pend.k, pend.w, 0)
      for (let i = 0; i < pend.ids.length; i++) touch(data, ids, pend.k, pend.ids[i])
      pend = { k: todayKey(), w: 0, ids: [] }
      save(data, ids)
      notify()
    }
    const scheduleFlush = () => {
      if (flushTimer) return
      flushTimer = ctx.setTimeout(() => {
        flushTimer = null
        flush()
      }, 5000)
    }
    const pending = () => {
      if (pend.k !== todayKey()) flush()
      return pend
    }

    const measure = () => {
      const text = ctx.editor.getText() || ''
      return [countWords(text), text.length]
    }
    ctx.onNoteOpen((noteId) => {
      if (noteId) last.set(noteId, measure())
      if (needCatchUp) scheduleFlush()
    })
    ctx.onNoteChange((noteId) => {
      if (!noteId) return
      const now = measure()
      const prev = last.get(noteId)
      last.set(noteId, now)
      if (!prev || (prev[0] === now[0] && prev[1] === now[1])) return
      const p = pending()
      if (now[0] > prev[0]) p.w += now[0] - prev[0]
      if (p.ids.indexOf(noteId) < 0) p.ids.push(noteId)
      scheduleFlush()
      notify()
    })
    ctx.onVaultChange((ev) => {
      if (!ev || !ev.noteId) return
      if (ev.type === 'delete') {
        last.delete(ev.noteId)
        notify()
        return
      }
      const notes = ctx.vault.listNotes() || []
      let note = null
      for (let i = 0; i < notes.length; i++) if (notes[i].id === ev.noteId) { note = notes[i]; break }
      const p = pending()
      // Only today's edits count live; older timestamps arrive through catch-up.
      if (note && typeof note.updatedAt === 'number' && keyOf(new Date(note.updatedAt)) === p.k) {
        if (p.ids.indexOf(ev.noteId) < 0) p.ids.push(ev.noteId)
        scheduleFlush()
      } else if (needCatchUp) scheduleFlush()
      notify()
    })

    const activeId = ctx.vault.getActiveNoteId()
    if (activeId) last.set(activeId, measure())

    const onHide = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', flush)
    ctx.onDispose(() => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', flush)
    })

    // Redraw when the date rolls over while the app stays open.
    let shownDay = todayKey()
    ctx.setInterval(() => {
      const k = todayKey()
      if (k === shownDay) return
      shownDay = k
      flush()
      notify()
    }, 30000)

    ctx.addStyle(CSS)

    // ---------- model ----------
    const createdCache = new Map()
    const createdOf = (id) => {
      if (createdCache.has(id)) return createdCache.get(id)
      let c = null
      try { c = ctx.vault.createdAt(id) } catch (e) { c = null }
      if (typeof c !== 'number' || !isFinite(c)) c = null
      createdCache.set(id, c)
      return c
    }

    // One pass over the note list plus what was recorded on this device.
    const buildModel = () => {
      const data = load()
      const ids = loadIds(data)
      const today = startOfToday()
      const tk = keyOf(today)
      const now = Date.now()
      const days = new Map()
      const get = (k) => {
        let e = days.get(k)
        if (!e) {
          e = { words: 0, rec: 0, notes: 0, created: 0, list: [], seen: {} }
          days.set(k, e)
        }
        return e
      }
      const add = (e, note, kind, time) => {
        const prev = e.seen[note.id]
        if (prev) {
          if (kind === 'created' && prev.kind !== 'created') { prev.kind = 'created'; e.created++ }
          if (time && (!prev.time || time > prev.time)) prev.time = time
          return
        }
        const row = { id: note.id, title: note.title, kind: kind, time: time }
        e.seen[note.id] = row
        e.list.push(row)
        if (kind === 'created') e.created++
      }
      for (const k in data.d) {
        const r = data.d[k]
        if (!KEY_RE.test(k) || !Array.isArray(r)) continue
        const e = get(k)
        e.words = r[0] | 0
        e.rec = r[1] | 0
      }
      if (pend.w > 0) get(pend.k).words += pend.w
      const notes = ctx.vault.listNotes() || []
      const byId = {}
      let earliest = tk
      for (let i = 0; i < notes.length; i++) {
        const n = notes[i]
        if (!n || !n.id) continue
        byId[n.id] = n
        const c = createdOf(n.id)
        if (c !== null && c <= now + 60000) {
          const k = keyOf(new Date(c))
          add(get(k), n, 'created', c)
          if (k < earliest) earliest = k
        }
        if (typeof n.updatedAt === 'number' && n.updatedAt <= now + 60000) {
          const k = keyOf(new Date(n.updatedAt))
          add(get(k), n, 'edited', n.updatedAt)
          if (k < earliest) earliest = k
        }
      }
      const addIds = (k, list) => {
        for (let i = 0; i < list.length; i++) {
          const n = byId[list[i]]
          if (n) add(get(k), n, 'edited', 0)
        }
      }
      for (const k in ids) if (KEY_RE.test(k) && Array.isArray(ids[k])) addIds(k, ids[k])
      if (pend.ids.length) addIds(pend.k, pend.ids)
      const active = []
      days.forEach((e, k) => {
        if (pend.k === k) {
          let extra = 0
          for (let i = 0; i < pend.ids.length; i++) if (!(ids[k] && ids[k].indexOf(pend.ids[i]) >= 0)) extra++
          e.rec += extra
        }
        e.notes = Math.max(e.list.length, e.rec)
        if (e.notes > 0 || e.words > 0) active.push(dayNum(k))
        if (k < earliest && (e.notes > 0 || e.words > 0)) earliest = k
      })
      active.sort((a, b) => a - b)
      const set = new Set(active)
      const tn = dayNum(tk)
      let cur = 0
      let d = set.has(tn) ? tn : tn - 1
      while (set.has(d)) { cur++; d-- }
      let best = 0
      let run = 0
      for (let i = 0; i < active.length; i++) {
        run = i > 0 && active[i] === active[i - 1] + 1 ? run + 1 : 1
        if (run > best) best = run
      }
      return { tk: tk, today: today, days: days, since: since, earliest: earliest, cur: cur, best: Math.max(best, cur), activeSet: set }
    }

    const valueOf = (model, k, metric) => {
      if (metric === 'words' && k < model.since) return null
      const e = model.days.get(k)
      if (!e) return 0
      return metric === 'words' ? e.words : e.notes
    }
    const dayText = (model, k) => {
      const e = model.days.get(k)
      const bits = []
      const n = e ? e.notes : 0
      bits.push(n ? plural(n, 'note', 'notes') : 'No notes')
      if (k >= model.since) bits.push(plural(e ? e.words : 0, 'word', 'words'))
      return bits.join(' \u00b7 ')
    }

    // ---------- heatmap ----------
    // Shared by the page and the code block. Cells are buttons with a roving tabindex.
    function createHeatmap(opts) {
      const wrap = el('div', 'bnact-hm')
      const wd = el('div', 'bnact-wd')
      wd.setAttribute('aria-hidden', 'true')
      const scroll = el('div', 'bnact-scroll')
      const months = el('div', 'bnact-months')
      months.setAttribute('aria-hidden', 'true')
      const grid = el('div', 'bnact-grid')
      grid.setAttribute('role', 'group')
      const tip = el('div', 'bnact-tip')
      tip.hidden = true
      tip.setAttribute('aria-hidden', 'true')
      scroll.appendChild(months)
      scroll.appendChild(grid)
      wrap.appendChild(wd)
      wrap.appendChild(scroll)
      wrap.appendChild(tip)

      let keys = []
      let cells = []
      let todayIdx = -1
      let sel = -1
      let rangeSig = ''
      let model = null
      let metric = 'notes'
      let userScrolled = false
      let anchoring = false
      const hover = make(() => window.matchMedia('(hover: hover) and (pointer: fine)'), null)

      const label = (i) => {
        const d = dateOf(keys[i])
        return (i === todayIdx ? 'Today, ' : '') + df(F_SHORT, d) + ': ' + dayText(model, keys[i])
      }
      const select = (i, focus) => {
        if (i < 0 || i > todayIdx || !cells[i]) return
        if (sel >= 0 && cells[sel]) {
          cells[sel].setAttribute('aria-selected', 'false')
          cells[sel].tabIndex = -1
        }
        sel = i
        cells[i].setAttribute('aria-selected', 'true')
        cells[i].tabIndex = 0
        if (focus) {
          try { cells[i].focus({ preventScroll: true }) } catch (e) { cells[i].focus() }
          reveal(i)
        }
        if (opts.onSelect) opts.onSelect(keys[i])
      }
      const reveal = (i) => {
        const c = cells[i]
        if (!c) return
        const left = c.offsetLeft
        const w = scroll.clientWidth
        if (left < scroll.scrollLeft + 4) scroll.scrollLeft = Math.max(0, left - 24)
        else if (left + c.offsetWidth > scroll.scrollLeft + w - 4) scroll.scrollLeft = left + c.offsetWidth - w + 24
      }

      const build = (start, weeks) => {
        const today = model.today
        const offset = (today.getDay() - start + 7) % 7
        const first = addDays(today, -offset - (weeks - 1) * 7)
        const sig = keyOf(first) + '|' + weeks + '|' + model.tk
        if (sig === rangeSig) return false
        rangeSig = sig
        keys = []
        for (let i = 0; i < weeks * 7; i++) keys.push(keyOf(addDays(first, i)))
        todayIdx = keys.indexOf(model.tk)
        grid.textContent = ''
        cells = []
        for (let i = 0; i < keys.length; i++) {
          const c = el('button', 'bnact-cell')
          c.type = 'button'
          c.tabIndex = -1
          c.setAttribute('data-i', String(i))
          if (i > todayIdx) {
            c.className = 'bnact-cell bnact-pad'
            c.setAttribute('aria-hidden', 'true')
            c.disabled = true
          } else {
            c.setAttribute('aria-selected', 'false')
            if (i === todayIdx) c.classList.add('bnact-today')
          }
          grid.appendChild(c)
          cells.push(c)
        }
        // Month names over the week that holds the 1st.
        months.textContent = ''
        const labels = []
        for (let col = 0; col < weeks; col++) {
          for (let r = 0; r < 7; r++) {
            const d = addDays(first, col * 7 + r)
            if (d.getDate() === 1) { labels.push({ col: col, d: d }); break }
          }
        }
        if (!labels.length || labels[0].col >= 3) labels.unshift({ col: 0, d: first })
        for (let i = 0; i < labels.length; i++) {
          const next = labels[i + 1]
          if (next && next.col - labels[i].col < 3) continue
          const s = el('span', '', df(F_MON, labels[i].d))
          s.style.left = 'calc(' + labels[i].col + ' * (var(--bnact-c) + var(--bnact-g)))'
          months.appendChild(s)
        }
        wd.textContent = ''
        for (let r = 0; r < 7; r++) {
          const d = addDays(first, r)
          const dow = d.getDay()
          wd.appendChild(el('span', '', dow === 1 || dow === 3 || dow === 5 ? df(F_WD, d) : ''))
        }
        return true
      }

      let scale = null
      const paint = () => {
        const vals = []
        for (let i = 0; i <= todayIdx; i++) vals.push(valueOf(model, keys[i], metric))
        scale = makeScale(vals)
        for (let i = 0; i <= todayIdx; i++) {
          const v = vals[i]
          const c = cells[i]
          c.setAttribute('data-l', v === null ? 'x' : String(scale.level(v)))
          c.setAttribute('aria-label', label(i))
        }
      }

      const size = () => {
        const avail = scroll.clientWidth
        if (!avail || !keys.length) return
        const weeks = keys.length / 7
        let g = 3
        let c = Math.floor((avail - (weeks - 1) * g) / weeks)
        if (c < 12) {
          g = 2
          c = Math.floor((avail - (weeks - 1) * g) / weeks)
        }
        c = Math.max(opts.min, Math.min(opts.max, c))
        if (c >= 12) g = 3
        wrap.style.setProperty('--bnact-c', c + 'px')
        wrap.style.setProperty('--bnact-g', g + 'px')
        if (!userScrolled) anchor()
      }
      const anchor = () => {
        anchoring = true
        scroll.scrollLeft = scroll.scrollWidth
        ctx.setTimeout(() => { anchoring = false }, 50)
      }
      const onScroll = () => {
        if (!anchoring) userScrolled = scroll.scrollLeft + scroll.clientWidth < scroll.scrollWidth - 4
      }
      scroll.addEventListener('scroll', onScroll, { passive: true })

      const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => size()) : null
      if (ro) ro.observe(scroll)
      else window.addEventListener('resize', size)

      const idxOf = (t) => {
        const n = t && t.closest ? t.closest('.bnact-cell[data-i]') : null
        if (!n || !grid.contains(n)) return -1
        const i = +n.getAttribute('data-i')
        return i <= todayIdx ? i : -1
      }
      const onClick = (e) => {
        const i = idxOf(e.target)
        if (i < 0) return
        e.preventDefault()
        e.stopPropagation()
        select(i, true)
      }
      const showTip = (i) => {
        const c = cells[i]
        if (!c) return
        tip.textContent = ''
        tip.appendChild(el('b', '', (i === todayIdx ? 'Today' : df(F_SHORT, dateOf(keys[i])))))
        tip.appendChild(document.createElement('br'))
        tip.appendChild(document.createTextNode(valueOf(model, keys[i], 'words') === null && metric === 'words' ? dayText(model, keys[i]) + ' \u00b7 words not recorded yet' : dayText(model, keys[i])))
        tip.hidden = false
        const wr = wrap.getBoundingClientRect()
        const cr = c.getBoundingClientRect()
        const tw = tip.offsetWidth
        const th = tip.offsetHeight
        let left = cr.left - wr.left + cr.width / 2 - tw / 2
        left = Math.max(0, Math.min(wr.width - tw, left))
        let top = cr.top - wr.top - th - 8
        if (top < -th / 2) top = cr.bottom - wr.top + 8
        tip.style.left = left + 'px'
        tip.style.top = top + 'px'
      }
      const onOver = (e) => {
        if (!hover || !hover.matches) return
        const i = idxOf(e.target)
        if (i < 0) { tip.hidden = true; return }
        showTip(i)
      }
      const onOut = (e) => {
        if (!e.relatedTarget || !grid.contains(e.relatedTarget)) tip.hidden = true
      }
      const onKey = (e) => {
        const steps = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 }
        let next = -1
        if (steps[e.key] !== undefined) next = sel + steps[e.key]
        else if (e.key === 'Home') next = 0
        else if (e.key === 'End') next = todayIdx
        else return
        e.preventDefault()
        e.stopPropagation()
        if (next < 0 || next > todayIdx) return
        tip.hidden = true
        select(next, true)
      }
      const swallow = (e) => e.stopPropagation()
      grid.addEventListener('click', onClick)
      grid.addEventListener('mouseover', onOver)
      grid.addEventListener('mouseout', onOut)
      grid.addEventListener('keydown', onKey)
      if (opts.swallow) {
        wrap.addEventListener('mousedown', swallow)
        wrap.addEventListener('pointerdown', swallow)
        wrap.addEventListener('touchstart', swallow, { passive: true })
      }

      return {
        el: wrap,
        update(m, met, start, weeks, selKey) {
          model = m
          metric = met
          const rebuilt = build(start, weeks)
          paint()
          grid.setAttribute('aria-label', (metric === 'words' ? 'Words written' : 'Notes created or edited') + ' per day, last ' + weeks + ' weeks. Arrow keys move between days.')
          const want = selKey ? keys.indexOf(selKey) : -1
          const hadFocus = sel >= 0 && document.activeElement === cells[sel]
          if (rebuilt) sel = -1
          select(want >= 0 && want <= todayIdx ? want : todayIdx, rebuilt && hadFocus)
          if (rebuilt) size()
          return scale
        },
        destroy() {
          if (ro) ro.disconnect()
          else window.removeEventListener('resize', size)
          wrap.remove()
        },
      }
    }

    const legendInto = (node, scale, metric, showUnrecorded) => {
      node.textContent = ''
      node.setAttribute('aria-hidden', 'true')
      const item = (l, text) => {
        const s = el('span')
        const sw = el('i', 'bnact-cell')
        sw.setAttribute('data-l', l)
        s.appendChild(sw)
        s.appendChild(document.createTextNode(text))
        node.appendChild(s)
      }
      if (showUnrecorded) item('x', 'Not recorded')
      item('0', '0')
      for (let i = 0; i < scale.steps.length; i++) item(String(scale.steps[i].level), scale.steps[i].label)
      const unit = el('span', '', metric === 'words' ? 'words' : 'notes')
      node.appendChild(unit)
    }

    // ---------- the page ----------
    const loadPrefs = () => {
      const p = readJSON(PREFS_KEY)
      return { metric: p && p.metric === 'words' ? 'words' : 'notes' }
    }

    const renderPage = (container) => {
      flush()
      const prefs = loadPrefs()
      const start = weekStartDay()
      let selKey = todayKey()
      let model = buildModel()
      let showAll = false

      const root = el('div', 'bnact bnact-page')

      // Caption + metric switch
      const top = el('div', 'bnact-top')
      const caption = el('p', 'bnact-caption')
      const seg = el('div', 'bnact-seg')
      seg.setAttribute('role', 'group')
      seg.setAttribute('aria-label', 'Measure')
      const segBtns = {}
      const addSeg = (metric, text) => {
        const b = el('button', '', text)
        b.type = 'button'
        b.addEventListener('click', () => {
          if (prefs.metric === metric) return
          prefs.metric = metric
          ctx.storage.set(PREFS_KEY, JSON.stringify(prefs))
          draw()
        })
        segBtns[metric] = b
        seg.appendChild(b)
      }
      addSeg('notes', 'Notes')
      addSeg('words', 'Words')
      top.appendChild(caption)
      top.appendChild(seg)

      // Tiles
      const tiles = el('div', 'bnact-tiles')
      const tile = (labelText) => {
        const t = el('div', 'bnact-tile')
        const l = el('p', 'bnact-tile-label', labelText)
        const v = el('p', 'bnact-tile-value')
        const s = el('p', 'bnact-tile-sub')
        t.appendChild(l)
        t.appendChild(v)
        t.appendChild(s)
        tiles.appendChild(t)
        return {
          set(value, unit, sub) {
            v.textContent = value
            if (unit) v.appendChild(el('span', 'bnact-tile-unit', unit))
            s.textContent = sub || '\u00a0'
          },
        }
      }
      const tToday = tile('Today')
      const tWeek = tile('This week')
      const tStreak = tile('Current streak')
      const tYear = tile('Active days')

      // Heatmap card
      const hmCard = el('section', 'bnact-card')
      const hmHead = el('div', 'bnact-card-head')
      const hmTitle = el('h2', 'bnact-card-title', 'Past year')
      const hmMeta = el('span', 'bnact-card-meta')
      hmHead.appendChild(hmTitle)
      hmHead.appendChild(hmMeta)
      const heat = createHeatmap({
        min: 11,
        max: 16,
        onSelect: (k) => {
          if (k !== selKey) showAll = false
          selKey = k
          drawDay()
          drawWeeks()
        },
      })
      const foot = el('div', 'bnact-foot')
      const hint = el('p', 'bnact-hint')
      const legend = el('div', 'bnact-legend')
      foot.appendChild(hint)
      foot.appendChild(legend)
      hmCard.appendChild(hmHead)
      hmCard.appendChild(heat.el)
      hmCard.appendChild(foot)

      // Day + weeks
      const cols = el('div', 'bnact-cols')
      const dayCard = el('section', 'bnact-card')
      dayCard.setAttribute('aria-live', 'polite')
      const weekCard = el('section', 'bnact-card')
      cols.appendChild(dayCard)
      cols.appendChild(weekCard)

      const about = el('p', 'bnact-about')

      root.appendChild(top)
      root.appendChild(tiles)
      root.appendChild(hmCard)
      root.appendChild(cols)
      root.appendChild(about)
      container.appendChild(root)

      const metricWord = (n, metric) => (metric === 'words' ? (n === 1 ? 'word' : 'words') : n === 1 ? 'note' : 'notes')
      const sumRange = (fromKey, days, metric) => {
        let total = 0
        let any = false
        const d0 = dateOf(fromKey)
        for (let i = 0; i < days; i++) {
          const v = valueOf(model, keyOf(addDays(d0, i)), metric)
          if (v !== null) { total += v; any = true }
        }
        return any ? total : null
      }
      const weekStartOf = (d) => addDays(d, -((d.getDay() - start + 7) % 7))

      const drawTiles = () => {
        const m = prefs.metric
        const other = m === 'words' ? 'notes' : 'words'
        const tk = model.tk
        const tv = valueOf(model, tk, m) || 0
        const ov = valueOf(model, tk, other)
        tToday.set(fmt(tv), metricWord(tv, m), ov === null ? '' : plural(ov, other === 'words' ? 'word' : 'note', other))
        const ws = weekStartOf(model.today)
        const daysIn = Math.round((dayNum(tk) - dayNum(keyOf(ws)))) + 1
        const wv = sumRange(keyOf(ws), daysIn, m) || 0
        let activeIn = 0
        for (let i = 0; i < daysIn; i++) if (model.activeSet.has(dayNum(keyOf(addDays(ws, i))))) activeIn++
        tWeek.set(fmt(wv), metricWord(wv, m), 'Active ' + activeIn + ' of ' + plural(daysIn, 'day', 'days'))
        tStreak.set(fmt(model.cur), model.cur === 1 ? 'day' : 'days', 'Longest ' + plural(model.best, 'day', 'days'))
        const yearAgo = dayNum(tk) - 364
        let activeYear = 0
        model.activeSet.forEach((n) => { if (n >= yearAgo && n <= dayNum(tk)) activeYear++ })
        tYear.set(fmt(activeYear), '', 'In the last 12 months')
      }

      const drawDay = () => {
        dayCard.textContent = ''
        const k = selKey
        const d = dateOf(k)
        const isToday = k === model.tk
        const e = model.days.get(k)
        const head = el('div', 'bnact-card-head')
        const title = el('h2', 'bnact-day-title', longDate(d))
        if (isToday) title.appendChild(el('span', 'bnact-chip', 'Today'))
        head.appendChild(title)
        dayCard.appendChild(head)
        head.style.marginBottom = '0'
        const nums = el('div', 'bnact-day-nums')
        const num = (value, text) => {
          const n = el('div', 'bnact-day-num')
          n.appendChild(el('b', '', value))
          n.appendChild(document.createTextNode(text))
          nums.appendChild(n)
        }
        const notes = e ? e.notes : 0
        const created = e ? e.created : 0
        num(fmt(notes), notes === 1 ? 'note' : 'notes')
        num(fmt(created), 'created')
        if (k >= model.since) num(fmt(e ? e.words : 0), e && e.words === 1 ? 'word written' : 'words written')
        else num('\u2013', 'words not recorded')
        dayCard.appendChild(nums)

        if (!e || !e.list.length) {
          const msg = isToday
            ? 'Nothing yet today. Notes you create or edit will appear here.'
            : notes > 0
              ? 'These notes were edited again later or deleted, so only the count is known.'
              : 'Nothing was written on this day.'
          dayCard.appendChild(el('p', 'bnact-empty', msg))
          return
        }
        const rows = e.list.slice().sort((a, b) => {
          if ((a.kind === 'created') !== (b.kind === 'created')) return a.kind === 'created' ? -1 : 1
          return (b.time || 0) - (a.time || 0)
        })
        const limit = showAll ? rows.length : 6
        const ul = el('ul', 'bnact-list')
        for (let i = 0; i < rows.length && i < limit; i++) {
          const r = rows[i]
          const li = el('li')
          const b = el('button', 'bnact-row')
          b.type = 'button'
          const main = el('span', 'bnact-row-main')
          main.appendChild(el('span', 'bnact-row-title', r.title || 'Untitled'))
          let meta = r.kind === 'created' ? 'Created' : 'Edited'
          if (r.time) meta += ' at ' + df(F_TIME, new Date(r.time))
          main.appendChild(el('span', 'bnact-row-meta', meta))
          b.appendChild(main)
          b.appendChild(chevron())
          b.addEventListener('click', () => { ctx.vault.openNote(r.id) })
          li.appendChild(b)
          ul.appendChild(li)
        }
        dayCard.appendChild(ul)
        if (rows.length > limit) {
          const more = el('button', 'bnact-link', 'Show all ' + rows.length + ' notes')
          more.type = 'button'
          more.style.marginTop = '8px'
          more.addEventListener('click', () => {
            showAll = true
            drawDay()
          })
          dayCard.appendChild(more)
        }
        if (notes > rows.length) {
          dayCard.appendChild(el('p', 'bnact-more', plural(notes - rows.length, 'more note was', 'more notes were') + ' edited this day and changed again later or deleted.'))
        }
      }

      const drawWeeks = () => {
        weekCard.textContent = ''
        const m = prefs.metric
        const head = el('div', 'bnact-card-head')
        head.appendChild(el('h2', 'bnact-card-title', 'Last 12 weeks'))
        const meta = el('span', 'bnact-card-meta')
        head.appendChild(meta)
        weekCard.appendChild(head)
        const ws = weekStartOf(model.today)
        const selWeek = keyOf(weekStartOf(dateOf(selKey)))
        const weeks = []
        let max = 0
        let total = 0
        let full = 0
        for (let i = 11; i >= 0; i--) {
          const s = addDays(ws, -7 * i)
          const days = i === 0 ? dayNum(model.tk) - dayNum(keyOf(s)) + 1 : 7
          const v = sumRange(keyOf(s), days, m)
          weeks.push({ start: s, v: v, cur: i === 0 })
          if (v !== null) {
            max = Math.max(max, v)
            // Average only over complete weeks since writing began.
            if (i > 0 && keyOf(addDays(s, 6)) >= model.earliest) { total += v; full++ }
          }
        }
        if (full && total) meta.textContent = 'Avg ' + compact(Math.round(total / full)) + ' ' + metricWord(2, m) + ' a week'
        const bars = el('ul', 'bnact-bars')
        const axis = el('ul', 'bnact-axis')
        bars.setAttribute('aria-label', (m === 'words' ? 'Words' : 'Notes') + ' per week')
        const narrow = root.classList.contains('bnact-narrow')
        for (let i = 0; i < weeks.length; i++) {
          const w = weeks[i]
          const li = el('li', 'bnact-bar')
          const isSel = keyOf(w.start) === selWeek
          if (isSel) li.classList.add('bnact-cur')
          if (!w.v) li.classList.add('bnact-none')
          const val = el('span', 'bnact-bar-val', w.v === null ? '\u2013' : compact(w.v))
          const fill = el('span', 'bnact-bar-fill')
          const h = w.v && max ? Math.max(2, Math.round((w.v / max) * 120)) : 0
          fill.style.height = h + 'px'
          li.appendChild(val)
          li.appendChild(fill)
          const range = df(F_MD, w.start) + (w.cur ? ' to today' : '\u2013' + df(F_MD, addDays(w.start, 6)))
          li.title = 'Week of ' + range + ': ' + (w.v === null ? 'not recorded' : fmt(w.v) + ' ' + metricWord(w.v, m))
          li.setAttribute('aria-label', li.title)
          bars.appendChild(li)
          const step = narrow ? 3 : 2
          const ax = el('li', (weeks.length - 1 - i) % step === 0 ? '' : 'bnact-skip', w.cur ? 'Now' : df(F_MD, w.start))
          ax.setAttribute('aria-hidden', 'true')
          axis.appendChild(ax)
        }
        weekCard.appendChild(bars)
        weekCard.appendChild(axis)
        if (!max) {
          weekCard.appendChild(el('p', 'bnact-insight', m === 'words'
            ? 'Weekly word counts build up here as you write on this device.'
            : 'Weekly totals build up here as you write.'))
          return
        }
        // Weekday rhythm over the past year.
        const byDow = [0, 0, 0, 0, 0, 0, 0]
        let activeDays = 0
        for (let i = 0; i < 365; i++) {
          const d = addDays(model.today, -i)
          const v = valueOf(model, keyOf(d), m)
          if (v) { byDow[d.getDay()] += v; activeDays++ }
        }
        if (activeDays >= 10) {
          let bi = 0
          for (let i = 1; i < 7; i++) if (byDow[i] > byDow[bi]) bi = i
          let sum = 0
          for (let i = 0; i < 7; i++) sum += byDow[i]
          const share = Math.round((byDow[bi] / sum) * 100)
          const ref = addDays(model.today, (bi - model.today.getDay() + 7) % 7)
          // An even week is 14% a day; only call out a weekday that clearly stands out.
          weekCard.appendChild(el('p', 'bnact-insight', share >= 19
            ? 'You write most on ' + df(F_WD_LONG, ref) + 's: ' + share + '% of your ' + (m === 'words' ? 'words' : 'notes') + ' in the past year.'
            : 'Your writing is spread evenly across the week.'))
        }
      }

      const draw = () => {
        model = buildModel()
        const m = prefs.metric
        for (const k in segBtns) segBtns[k].setAttribute('aria-pressed', String(k === m))
        const sinceDate = dateOf(model.since)
        caption.textContent = m === 'words'
          ? 'Words written on this device since ' + df(F_MDY, sinceDate) + '.'
          : 'Notes created or edited each day.'
        drawTiles()
        const scale = heat.update(model, m, start, 53, selKey)
        const firstKey = keyOf(addDays(model.today, -370))
        legendInto(legend, scale, m, m === 'words' && model.since > firstKey)
        let activeYear = 0
        const yearAgo = dayNum(model.tk) - 364
        model.activeSet.forEach((n) => { if (n >= yearAgo) activeYear++ })
        let total = 0
        for (let i = 0; i < 365; i++) total += valueOf(model, keyOf(addDays(model.today, -i)), m) || 0
        hmMeta.textContent = fmt(total) + ' ' + metricWord(total, m) + ' in the last year'
        hint.textContent = activeYear <= 3
          ? 'Each square is a day. Write or edit a note and today fills in.'
          : m === 'words' && model.since === model.tk
            ? 'Words are counted from today, as you type on this device. Notes shows your full history.'
            : ''
        hint.hidden = !hint.textContent
        about.textContent = 'Notes are counted once per day when created or edited. Before ' + df(F_MDY, sinceDate) +
          ', only each note\u2019s creation and latest edit are known. Words are counted as you type on this device and are not synced. Type /activity in a note to add a compact graph.'
        drawDay()
        drawWeeks()
      }

      // Layout follows the page width, not the window.
      let lastW = -1
      const layout = () => {
        const w = root.clientWidth
        if (!w || w === lastW) return
        const wasNarrow = root.classList.contains('bnact-narrow')
        lastW = w
        root.classList.toggle('bnact-narrow', w < 560)
        root.classList.toggle('bnact-mid', w < 760)
        if (wasNarrow !== root.classList.contains('bnact-narrow')) drawWeeks()
      }
      const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(layout) : null
      if (ro) ro.observe(root)
      else window.addEventListener('resize', layout)
      root.classList.add('bnact-narrow', 'bnact-mid')
      layout()

      let timer = 0
      const onData = () => {
        if (timer) return
        timer = window.setTimeout(() => {
          timer = 0
          draw()
        }, 150)
      }
      listeners.add(onData)
      draw()

      return () => {
        listeners.delete(onData)
        if (timer) window.clearTimeout(timer)
        if (ro) ro.disconnect()
        else window.removeEventListener('resize', layout)
        heat.destroy()
        root.remove()
      }
    }

    const openPage = () => ctx.openView(VIEW)

    ctx.registerView({ id: VIEW, title: 'Activity', icon: 'chart', render: renderPage })

    // ---------- code block ----------
    ctx.registerCodeBlockRenderer('activity', (host, source, context) => {
      flush()
      const opts = parseOptions(source)
      const start = opts.start >= 0 ? opts.start : weekStartDay()
      const root = el('div', 'bnact bnact-block')
      const head = el('div', 'bnact-block-head')
      const foot = el('div', 'bnact-foot')
      const detail = el('div', 'bnact-detail')
      detail.setAttribute('aria-live', 'polite')
      const legend = el('div', 'bnact-legend')
      foot.appendChild(detail)
      foot.appendChild(legend)
      let model = null
      let selKey = todayKey()
      const describe = () => {
        detail.textContent = ''
        if (!model) return
        detail.appendChild(el('b', '', selKey === model.tk ? 'Today' : df(F_SHORT, dateOf(selKey))))
        detail.appendChild(document.createTextNode(' \u00b7 ' + dayText(model, selKey)))
      }
      const heat = createHeatmap({
        min: 9,
        max: 13,
        swallow: !!(context && context.editor),
        onSelect: (k) => {
          selKey = k
          describe()
        },
      })
      root.appendChild(head)
      root.appendChild(heat.el)
      root.appendChild(foot)
      host.appendChild(root)
      const stat = (value, text) => {
        const s = el('span')
        s.appendChild(el('b', '', value))
        s.appendChild(document.createTextNode(' ' + text))
        head.appendChild(s)
      }
      const draw = () => {
        model = buildModel()
        head.textContent = ''
        const first = keyOf(addDays(model.today, -(opts.weeks * 7)))
        let total = 0
        let active = 0
        model.activeSet.forEach((n) => { if (n > dayNum(first)) active++ })
        for (let i = 0; i < opts.weeks * 7; i++) total += valueOf(model, keyOf(addDays(model.today, -i)), opts.metric) || 0
        stat(fmt(total), (opts.metric === 'words' ? (total === 1 ? 'word' : 'words') : total === 1 ? 'note' : 'notes'))
        stat(fmt(active), active === 1 ? 'active day' : 'active days')
        stat(plural(model.cur, 'day', 'days'), 'streak')
        const open = el('button', 'bnact-link', 'Open activity')
        open.type = 'button'
        open.style.marginLeft = 'auto'
        open.addEventListener('mousedown', (e) => e.stopPropagation())
        open.addEventListener('click', (e) => {
          e.stopPropagation()
          openPage()
        })
        head.appendChild(open)
        const scale = heat.update(model, opts.metric, start, opts.weeks, selKey)
        legendInto(legend, scale, opts.metric, false)
        describe()
      }
      let timer = 0
      const onData = () => {
        if (timer) return
        timer = window.setTimeout(() => {
          timer = 0
          draw()
        }, 300)
      }
      draw()
      listeners.add(onData)
      return () => {
        listeners.delete(onData)
        if (timer) window.clearTimeout(timer)
        heat.destroy()
        root.remove()
      }
    })

    // ---------- statusbar ----------
    const pill = el('button', 'bnact-status')
    pill.type = 'button'
    const pillText = el('span', 'bnact-num')
    pill.appendChild(glyph())
    pill.appendChild(pillText)
    pill.addEventListener('click', openPage)
    const drawPill = () => {
      const m = buildModel()
      const e = m.days.get(m.tk)
      const words = e ? e.words : 0
      pillText.textContent = words > 0 ? plural(words, 'word', 'words') + ' today' : m.cur > 0 ? m.cur + '-day streak' : 'Activity'
      const t = 'Today: ' + dayText(m, m.tk) + '. Streak: ' + plural(m.cur, 'day', 'days') + '. Open activity'
      pill.title = t
      pill.setAttribute('aria-label', t)
    }
    listeners.add(drawPill)
    drawPill()
    ctx.registerStatusItem(pill)

    ctx.registerActions(() => [{
      icon: 'chart',
      title: 'Open activity',
      keywords: 'activity heatmap graph calendar streak contribution history words writing stats',
      run: openPage,
    }])

    ctx.registerCommand({
      id: ID + '.insert',
      title: 'Activity graph',
      description: 'Insert a heatmap of your writing',
      slashTrigger: 'activity',
      keywords: ['heatmap', 'graph', 'streak', 'calendar', 'contribution'],
      execute: (ec) => {
        let prefix = ''
        try {
          const cur = ctx.editor.getCursor()
          const line = (ctx.editor.getText() || '').split('\n')[cur.line] || ''
          if (line.slice(0, cur.col).trim()) prefix = '\n'
        } catch (e) { /* ignore */ }
        const block = prefix + '```activity\nweeks: 26\nmetric: notes\n```\n'
        ec.insertBlockText(block, prefix ? 5 : 4, 0)
      },
    })

    ctx.onDispose(() => {
      listeners.clear()
      try { flush() } catch (e) { /* ignore */ }
    })

    if (needCatchUp) scheduleFlush()
  },
}
