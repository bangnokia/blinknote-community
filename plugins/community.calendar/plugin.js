// Calendar for Blink Note.
// A full Calendar page: a month grid that shows, for each day, whether a daily note
// (a note titled YYYY-MM-DD) exists and how many notes were created or last edited,
// next to an agenda for the selected day. Open it from the sidebar, the statusbar
// date, the actions palette (Cmd/Ctrl+K) or Alt+Shift+C.

const VIEW = 'calendar'
const DAY_MS = 86400000
const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const SVG_NS = 'http://www.w3.org/2000/svg'
const MAX_DOTS = 4
const SUNDAY_FIRST_REGIONS = ['US', 'CA', 'MX', 'BR', 'JP', 'KR', 'TW', 'HK', 'PH', 'IL', 'IN', 'ZA', 'SA', 'PE', 'CO', 'VE', 'GT', 'DO', 'PR', 'TH']

const pad = (n) => (n < 10 ? '0' : '') + n
const keyOf = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
// Dates are built from local calendar parts at noon, so DST shifts never move the day.
const makeDate = (y, m, d) => new Date(y, m, d, 12)
const today = () => {
  const n = new Date()
  return makeDate(n.getFullYear(), n.getMonth(), n.getDate())
}
const addDays = (d, n) => makeDate(d.getFullYear(), d.getMonth(), d.getDate() + n)
const daysInMonth = (y, m) => new Date(y, m + 1, 0, 12).getDate()
const addMonths = (d, n) => {
  const first = makeDate(d.getFullYear(), d.getMonth() + n, 1)
  const y = first.getFullYear()
  const m = first.getMonth()
  return makeDate(y, m, Math.min(d.getDate(), daysInMonth(y, m)))
}
const sameMonth = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth()
const dayDiff = (a, b) => Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / DAY_MS)

function parseKey(text) {
  const match = DAY_RE.exec(String(text || '').trim())
  if (!match) return null
  const y = Number(match[1])
  const m = Number(match[2]) - 1
  const d = Number(match[3])
  const date = makeDate(y, m, d)
  if (date.getFullYear() !== y || date.getMonth() !== m || date.getDate() !== d) return null
  return date
}

// ISO 8601 week: the week that holds the Thursday, counted in UTC from calendar parts.
function isoWeek(date) {
  const t = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())
  const dow = (new Date(t).getUTCDay() + 6) % 7
  const thursday = new Date(t + (3 - dow) * DAY_MS)
  const jan1 = Date.UTC(thursday.getUTCFullYear(), 0, 1)
  return Math.floor((thursday.getTime() - jan1) / DAY_MS / 7) + 1
}

function formatter(options) {
  try {
    return new Intl.DateTimeFormat(undefined, options)
  } catch (e) {
    return null
  }
}

function localeWeekStart() {
  try {
    const lang = (navigator.languages && navigator.languages[0]) || navigator.language || 'en-US'
    if (typeof Intl.Locale === 'function') {
      const loc = new Intl.Locale(lang)
      const info = typeof loc.getWeekInfo === 'function' ? loc.getWeekInfo() : loc.weekInfo
      if (info && info.firstDay === 7) return 0
      if (info && info.firstDay === 1) return 1
    }
    const region = (/[-_]([A-Za-z]{2})(?:[-_]|$)/.exec(lang) || [])[1]
    if (region && SUNDAY_FIRST_REGIONS.indexOf(region.toUpperCase()) >= 0) return 0
  } catch (e) {
    // fall through
  }
  return 1
}

const isApple = () => {
  try {
    return /Mac|iPhone|iPad/.test(navigator.platform || '')
  } catch (e) {
    return false
  }
}

const el = (tag, cls, text) => {
  const node = document.createElement(tag)
  if (cls) node.className = cls
  if (text != null) node.textContent = text
  return node
}

const ICONS = {
  left: ['M15 6l-6 6 6 6'],
  right: ['M9 6l6 6-6 6'],
  down: ['M7 10l5 5 5-5'],
  plus: ['M12 5v14', 'M5 12h14'],
  arrow: ['M5 12h14', 'M13 6l6 6-6 6'],
  cal: ['M4 7.5A2.5 2.5 0 0 1 6.5 5h11A2.5 2.5 0 0 1 20 7.5v10a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5z', 'M4 10h16', 'M8.5 3v4', 'M15.5 3v4'],
}

function svgIcon(name, size) {
  const svg = document.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('width', String(size || 16))
  svg.setAttribute('height', String(size || 16))
  svg.setAttribute('fill', 'none')
  svg.setAttribute('stroke', 'currentColor')
  svg.setAttribute('stroke-width', '1.5')
  svg.setAttribute('stroke-linecap', 'round')
  svg.setAttribute('stroke-linejoin', 'round')
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('focusable', 'false')
  const paths = ICONS[name] || []
  for (let i = 0; i < paths.length; i++) {
    const p = document.createElementNS(SVG_NS, 'path')
    p.setAttribute('d', paths[i])
    svg.append(p)
  }
  return svg
}

// Turns the first lines of a note into a short plain-text preview and counts its tasks.
function summarize(content, title) {
  const lines = String(content || '').split('\n')
  const preview = []
  let open = 0
  let done = 0
  let inFence = false
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]
    if (/^\s*(```|~~~)/.test(raw)) {
      inFence = !inFence
      continue
    }
    if (inFence) continue
    if (/^\s*[-*+] \[ \]/.test(raw)) open++
    else if (/^\s*[-*+] \[[xX]\]/.test(raw)) done++
    if (preview.length >= 3) continue
    let line = raw.trim()
    if (!line) continue
    if (/^#{1,6}\s/.test(line)) {
      const heading = line.replace(/^#{1,6}\s+/, '')
      if (heading === title || i < 2) continue
      line = heading
    }
    if (/^(---|\*\*\*|___)$/.test(line)) continue
    line = line
      .replace(/^>\s?/, '')
      .replace(/^[-*+] \[[ xX]\]\s*/, '')
      .replace(/^[-*+]\s+/, '')
      .replace(/^\d+[.)]\s+/, '')
      .replace(/!?\[\[([^\]|]+)\|?([^\]]*)\]\]/g, (m, a, b) => b || a)
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/(\*\*|__|~~|`)/g, '')
      .trim()
    if (line) preview.push(line)
  }
  return { preview, open, done }
}

const CSS = `
.bn-cal-trigger {
  appearance: none;
  -webkit-appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 26px;
  margin: 0 10px 0 0;
  padding: 0 6px;
  border: 0;
  border-radius: var(--blinknote-radius-xs);
  background: transparent;
  color: var(--blinknote-text-faint);
  font-family: var(--blinknote-font-ui);
  font-size: var(--blinknote-text-sm);
  font-weight: 400;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  white-space: nowrap;
}
.bn-cal-trigger svg { width: 14px; height: 14px; flex-shrink: 0; }
.bn-cal-trigger:hover { color: var(--blinknote-text); background: var(--blinknote-item-hover); }
.bn-cal-trigger:focus-visible { outline: 2px solid var(--blinknote-accent); outline-offset: 1px; }
@media (max-width: 720px), (pointer: coarse) and (max-height: 560px) {
  .bn-cal-trigger {
    min-height: 48px;
    min-width: 48px;
    justify-content: center;
    margin: 0;
    color: var(--blinknote-text-secondary);
  }
}

.bn-cal {
  color: var(--blinknote-text);
  font-variant-numeric: tabular-nums;
  -webkit-tap-highlight-color: transparent;
}
.bn-cal-title, .bn-cal-btn, .bn-cal-month, .bn-cal-chip, .bn-cal-check,
.bn-cal-card, .bn-cal-row, .bn-cal-primary {
  appearance: none;
  -webkit-appearance: none;
  margin: 0;
  font-family: inherit;
  line-height: 1.2;
  color: var(--blinknote-text);
}
.bn-cal :focus { outline: none; }
.bn-cal button:focus-visible {
  outline: 2px solid var(--blinknote-accent);
  outline-offset: 1px;
}
.bn-cal-layout {
  display: flex;
  flex-direction: column;
  gap: 28px;
}
.bn-cal[data-size='wide'] .bn-cal-layout {
  display: grid;
  grid-template-columns: minmax(0, 1.55fr) minmax(0, 1fr);
  gap: 40px;
  align-items: start;
}
.bn-cal-main { min-width: 0; }
.bn-cal[data-size='wide'] .bn-cal-main { grid-column: 1; grid-row: 1; }
.bn-cal[data-size='wide'] .bn-cal-agenda { grid-column: 2; grid-row: 1 / span 2; }
.bn-cal[data-size='wide'] .bn-cal-settings { grid-column: 1; grid-row: 2; margin-top: -28px; }
.bn-cal-settings {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
  font-size: var(--blinknote-text-sm);
  color: var(--blinknote-text-muted);
}
.bn-cal[data-size='narrow'] .bn-cal-settings,
.bn-cal[data-size='mid'] .bn-cal-settings {
  padding-top: 16px;
  border-top: 1px solid var(--blinknote-border-soft);
}

/* Month bar */
.bn-cal-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 0 0 2px;
}
.bn-cal-heading { flex: 1; min-width: 0; }
.bn-cal-title {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 100%;
  min-height: 36px;
  margin-left: -8px;
  padding: 0 6px 0 8px;
  border: 0;
  border-radius: var(--blinknote-radius-sm);
  background: transparent;
  font-size: var(--blinknote-text-xl);
  font-weight: 500;
  letter-spacing: -0.02em;
  line-height: 1.2;
  white-space: nowrap;
  cursor: pointer;
}
.bn-cal-title span { overflow: hidden; text-overflow: ellipsis; }
.bn-cal-title svg { flex-shrink: 0; color: var(--blinknote-text-muted); transition: transform var(--blinknote-dur-fast, 120ms) ease; }
.bn-cal-title[aria-expanded='true'] svg { transform: rotate(180deg); }
.bn-cal-title:hover { background: var(--blinknote-item-hover); }
.bn-cal-sum {
  margin: 0 0 16px;
  font-size: var(--blinknote-text-sm);
  color: var(--blinknote-text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.bn-cal-nav { display: flex; align-items: center; gap: 2px; flex-shrink: 0; }
.bn-cal-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-width: 36px;
  height: 36px;
  padding: 0 12px;
  border: 0;
  border-radius: var(--blinknote-radius-sm);
  background: transparent;
  color: var(--blinknote-text-secondary);
  font-size: var(--blinknote-text-base);
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
}
.bn-cal-btn.is-icon { padding: 0; }
.bn-cal-btn:hover { background: var(--blinknote-item-hover); color: var(--blinknote-text); }
.bn-cal-btn.is-outline { border: 1px solid var(--blinknote-border); }

.bn-cal[data-size='narrow'] .bn-cal-bar { gap: 4px; }
.bn-cal[data-size='narrow'] .bn-cal-title { font-size: var(--blinknote-text-lg); min-height: 40px; }
.bn-cal[data-size='narrow'] .bn-cal-btn { min-width: 40px; height: 40px; }
.bn-cal[data-size='narrow'] .bn-cal-btn.is-outline { padding: 0 12px; }

/* Grid */
.bn-cal-grid {
  width: 100%;
  border-collapse: collapse;
  border-spacing: 0;
  table-layout: fixed;
}
.bn-cal-grid th {
  height: 30px;
  padding: 0;
  font-size: var(--blinknote-text-sm);
  font-weight: 500;
  color: var(--blinknote-text-muted);
  text-align: center;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.bn-cal-grid col.bn-cal-wkcol { width: 30px; }
.bn-cal-grid .bn-cal-wk {
  font-size: var(--blinknote-text-xs);
  font-weight: 400;
  color: var(--blinknote-text-faint);
  text-align: left;
  vertical-align: top;
  padding-top: 14px;
}
.bn-cal[data-size='mid'] .bn-cal-grid tbody .bn-cal-wk { padding-top: 16px; }
.bn-cal[data-size='wide'] .bn-cal-grid tbody .bn-cal-wk { padding-top: 17px; }
.bn-cal-grid thead .bn-cal-wk { vertical-align: middle; padding-top: 0; }
.bn-cal-td {
  padding: 2px;
  vertical-align: top;
  cursor: pointer;
}
.bn-cal-day {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
  box-sizing: border-box;
  height: 52px;
  padding: 6px 2px 8px;
  border-radius: var(--blinknote-radius-md);
  line-height: 1;
}
.bn-cal-num {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 26px;
  height: 26px;
  padding: 0 2px;
  box-sizing: border-box;
  border-radius: var(--blinknote-radius-pill);
  font-size: var(--blinknote-text-base);
  font-weight: 400;
  color: var(--blinknote-text);
}
.bn-cal-dots {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
  height: 6px;
}
.bn-cal-dot {
  box-sizing: border-box;
  width: 5px;
  height: 5px;
  border-radius: var(--blinknote-radius-pill);
  flex-shrink: 0;
}
.bn-cal-dot.is-daily { width: 6px; height: 6px; background: var(--blinknote-accent); }
.bn-cal-dot.is-new { background: var(--blinknote-text-muted); }
.bn-cal-dot.is-edit { border: 1px solid var(--blinknote-text-muted); }
.bn-cal-more {
  font-size: var(--blinknote-text-xs);
  line-height: 6px;
  color: var(--blinknote-text-muted);
}
@media (hover: hover) {
  .bn-cal-td:hover .bn-cal-day { background: var(--blinknote-item-hover); }
}
.bn-cal-td.is-out .bn-cal-day { opacity: 0.42; }
.bn-cal-td.is-out .bn-cal-num { color: var(--blinknote-text-muted); }
.bn-cal-td.is-weekend .bn-cal-num { color: var(--blinknote-text-secondary); }
.bn-cal-td.is-today .bn-cal-num {
  background: var(--blinknote-accent);
  color: var(--blinknote-on-accent);
  font-weight: 600;
}
.bn-cal-td.is-sel .bn-cal-day,
.bn-cal-td.is-sel:hover .bn-cal-day {
  background: var(--blinknote-accent-soft);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--blinknote-accent) 45%, transparent);
}
.bn-cal-td.is-sel:not(.is-today) .bn-cal-num { font-weight: 600; color: var(--blinknote-text); }
.bn-cal-td:focus-visible .bn-cal-day {
  box-shadow: inset 0 0 0 2px var(--blinknote-accent);
}
.bn-cal[data-size='mid'] .bn-cal-day { height: 64px; padding-top: 8px; padding-bottom: 10px; }
.bn-cal[data-size='wide'] .bn-cal-day {
  height: 76px;
  align-items: flex-start;
  padding: 8px 8px 11px;
}
.bn-cal[data-size='wide'] .bn-cal-dots { padding-left: 6px; }
.bn-cal[data-size='wide'] .bn-cal-grid tbody tr + tr > * { border-top: 1px solid var(--blinknote-border-soft); }
.bn-cal[data-size='wide'] .bn-cal-num { font-size: var(--blinknote-text-md); min-width: 28px; height: 28px; }
.bn-cal[data-size='wide'] .bn-cal-grid th:not(.bn-cal-wk) { text-align: left; padding-left: 16px; }

/* Month and year jump */
.bn-cal-jump { padding: 4px 0 8px; }
.bn-cal-jump[hidden] { display: none; }
.bn-cal-year {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 0 0 12px;
  padding: 0 0 10px;
  border-bottom: 1px solid var(--blinknote-border-soft);
}
.bn-cal-year-label { font-size: var(--blinknote-text-lg); font-weight: 500; }
.bn-cal-months {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
}
.bn-cal-month {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 64px;
  padding: 8px 4px;
  border: 1px solid transparent;
  border-radius: var(--blinknote-radius-md);
  background: transparent;
  cursor: pointer;
}
@media (hover: hover) {
  .bn-cal-month:hover { background: var(--blinknote-item-hover); }
}
.bn-cal-month-name { font-size: var(--blinknote-text-base); font-weight: 500; }
.bn-cal-month-count { font-size: var(--blinknote-text-xs); line-height: 14px; height: 14px; color: var(--blinknote-text-muted); }
.bn-cal-month.is-now .bn-cal-month-name { color: var(--blinknote-accent); }
.bn-cal-month[aria-current='true'] {
  background: var(--blinknote-accent-soft);
  border-color: color-mix(in srgb, var(--blinknote-accent) 45%, transparent);
}

/* Footer: legend and settings */
.bn-cal-foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 20px;
  margin: 14px 0 0;
  padding: 12px 0 0;
  border-top: 1px solid var(--blinknote-border-soft);
  font-size: var(--blinknote-text-sm);
  color: var(--blinknote-text-muted);
}
.bn-cal-legend { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; }
.bn-cal-legend span { display: inline-flex; align-items: center; gap: 6px; }
.bn-cal-seg {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.bn-cal-seg-group {
  display: inline-flex;
  padding: 2px;
  border: 1px solid var(--blinknote-border);
  border-radius: var(--blinknote-radius-sm);
}
.bn-cal-chip {
  min-width: 40px;
  height: 26px;
  padding: 0 8px;
  border: 0;
  border-radius: var(--blinknote-radius-xs);
  background: transparent;
  color: var(--blinknote-text-muted);
  font-size: var(--blinknote-text-sm);
  font-weight: 500;
  cursor: pointer;
}
.bn-cal-chip:hover { color: var(--blinknote-text); }
.bn-cal-chip[aria-pressed='true'] {
  background: var(--blinknote-item-hover);
  color: var(--blinknote-text);
}
.bn-cal-check {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 32px;
  padding: 0 6px;
  border: 0;
  border-radius: var(--blinknote-radius-sm);
  background: transparent;
  color: var(--blinknote-text-muted);
  font-size: var(--blinknote-text-sm);
  cursor: pointer;
}
.bn-cal-check:hover { color: var(--blinknote-text); }
.bn-cal-box {
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 14px;
  height: 14px;
  border: 1px solid var(--blinknote-border-strong);
  border-radius: 4px;
}
.bn-cal-check[aria-pressed='true'] .bn-cal-box {
  border-color: var(--blinknote-accent);
  background: var(--blinknote-accent);
}
.bn-cal-check[aria-pressed='true'] .bn-cal-box::after {
  content: '';
  width: 6px;
  height: 3px;
  margin-top: -2px;
  border-left: 1.5px solid var(--blinknote-on-accent);
  border-bottom: 1.5px solid var(--blinknote-on-accent);
  transform: rotate(-45deg);
}

/* Agenda */
.bn-cal-agenda { min-width: 0; }
.bn-cal[data-size='wide'] .bn-cal-agenda {
  position: sticky;
  top: 0;
  padding: 6px 0 0 32px;
  border-left: 1px solid var(--blinknote-border-soft);
}
.bn-cal[data-size='narrow'] .bn-cal-agenda,
.bn-cal[data-size='mid'] .bn-cal-agenda {
  padding-top: 20px;
  border-top: 1px solid var(--blinknote-border-soft);
}
.bn-cal-when {
  margin: 0 0 4px;
  font-size: var(--blinknote-text-sm);
  font-weight: 500;
  color: var(--blinknote-text-muted);
}
.bn-cal-when.is-today { color: var(--blinknote-accent); }
.bn-cal-date {
  margin: 0 0 18px;
  font-size: var(--blinknote-text-lg);
  font-weight: 500;
  line-height: 1.3;
  letter-spacing: -0.015em;
}
.bn-cal-card {
  display: block;
  box-sizing: border-box;
  width: 100%;
  padding: 14px 16px;
  border: 1px solid var(--blinknote-border);
  border-radius: var(--blinknote-radius-lg);
  background: transparent;
  text-align: left;
  cursor: pointer;
}
@media (hover: hover) {
  .bn-cal-card:hover { background: var(--blinknote-item-hover); }
}
.bn-cal-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: 0 0 8px;
}
.bn-cal-card-label {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: var(--blinknote-text-sm);
  font-weight: 500;
  color: var(--blinknote-text-secondary);
}
.bn-cal-card-open {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: var(--blinknote-text-sm);
  color: var(--blinknote-text-muted);
}
.bn-cal-card:hover .bn-cal-card-open { color: var(--blinknote-accent); }
.bn-cal-preview {
  margin: 0;
  font-size: var(--blinknote-text-base);
  line-height: 1.55;
  color: var(--blinknote-text);
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 4;
  overflow: hidden;
  overflow-wrap: anywhere;
}
.bn-cal-preview.is-empty { color: var(--blinknote-text-muted); }
.bn-cal-preview.is-loading { color: var(--blinknote-text-faint); }
.bn-cal-tasks {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
  margin: 10px 0 0;
  font-size: var(--blinknote-text-sm);
  color: var(--blinknote-text-muted);
}
.bn-cal-tasks .is-open { color: var(--blinknote-text-secondary); }
.bn-cal-missing {
  padding: 16px;
  border: 1px dashed var(--blinknote-border-strong);
  border-radius: var(--blinknote-radius-lg);
}
.bn-cal-missing p {
  margin: 0 0 12px;
  font-size: var(--blinknote-text-base);
  color: var(--blinknote-text-secondary);
}
.bn-cal-primary {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 36px;
  padding: 0 14px 0 12px;
  border: 0;
  border-radius: var(--blinknote-radius-sm);
  background: var(--blinknote-accent);
  color: var(--blinknote-on-accent);
  font-size: var(--blinknote-text-base);
  font-weight: 500;
  cursor: pointer;
}
.bn-cal-primary:hover { background: var(--blinknote-accent-hover, var(--blinknote-accent)); }
.bn-cal-section { margin: 24px 0 0; }
.bn-cal-section h3 {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 4px;
  font-size: var(--blinknote-text-sm);
  font-weight: 500;
  color: var(--blinknote-text-muted);
}
.bn-cal-count { color: var(--blinknote-text-faint); font-weight: 400; }
.bn-cal-list { margin: 0 -8px; padding: 0; list-style: none; }
.bn-cal-row {
  display: flex;
  align-items: center;
  gap: 12px;
  box-sizing: border-box;
  width: 100%;
  min-height: 38px;
  padding: 0 8px;
  border: 0;
  border-radius: var(--blinknote-radius-sm);
  background: transparent;
  text-align: left;
  cursor: pointer;
}
@media (hover: hover) {
  .bn-cal-row:hover { background: var(--blinknote-item-hover); }
}
.bn-cal-row-title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: var(--blinknote-text-base);
}
.bn-cal-row-meta {
  flex-shrink: 0;
  font-size: var(--blinknote-text-sm);
  color: var(--blinknote-text-muted);
}
.bn-cal-empty {
  margin: 24px 0 0;
  font-size: var(--blinknote-text-base);
  color: var(--blinknote-text-muted);
}
.bn-cal-near { display: flex; flex-wrap: wrap; gap: 6px; margin: 10px 0 0 -12px; }
.bn-cal-sr {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
  border: 0;
}
@media (pointer: coarse) {
  .bn-cal-btn { min-width: 44px; height: 44px; }
  .bn-cal-row { min-height: 46px; }
  .bn-cal-chip { height: 34px; min-width: 46px; }
  .bn-cal-check { height: 40px; }
  .bn-cal-primary { height: 42px; }
}
@media (prefers-reduced-motion: reduce) {
  .bn-cal-title svg { transition: none; }
}
`

export default {
  kind: 'plugin',
  id: 'community.calendar',
  name: 'Calendar',
  description: 'A calendar page for your notes: daily notes, what you wrote and edited each day, and a day agenda.',
  version: '2.0.0',
  apiVersion: 2,

  activate(ctx) {
    const stored = ctx.storage.get('weekStart')
    let weekStart = stored === '0' ? 0 : stored === '1' ? 1 : localeWeekStart()
    let showWeeks = ctx.storage.get('weekNumbers') === '1'

    const FALLBACK_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
    const FALLBACK_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
    const fmtMonthYear = formatter({ month: 'long', year: 'numeric' })
    const fmtMonthShort = formatter({ month: 'short' })
    const fmtShort = formatter({ month: 'short', day: 'numeric' })
    const fmtLong = formatter({ weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })
    const fmtDayTitle = formatter({ weekday: 'long', month: 'long', day: 'numeric' })
    const fmtWeekdayShort = formatter({ weekday: 'short' })
    const fmtWeekdayLong = formatter({ weekday: 'long' })
    const fmtTime = formatter({ hour: 'numeric', minute: '2-digit' })
    const fmtDateTime = formatter({ month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
    let fmtRel = null
    try {
      fmtRel = typeof Intl.RelativeTimeFormat === 'function' ? new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' }) : null
    } catch (e) {
      fmtRel = null
    }
    const fmt = (f, date, fallback) => {
      try {
        return f ? f.format(date) : fallback
      } catch (e) {
        return fallback
      }
    }
    // 2023-01-01 was a Sunday; index 0..6 gives Sunday..Saturday.
    const weekdayDate = (i) => makeDate(2023, 0, 1 + i)
    const weekdayShort = (i) => fmt(fmtWeekdayShort, weekdayDate(i), FALLBACK_DAYS[i].slice(0, 3))
    const weekdayLong = (i) => fmt(fmtWeekdayLong, weekdayDate(i), FALLBACK_DAYS[i])
    const monthYear = (d) => fmt(fmtMonthYear, d, FALLBACK_MONTHS[d.getMonth()] + ' ' + d.getFullYear())
    const monthShort = (m) => fmt(fmtMonthShort, makeDate(2023, m, 1), FALLBACK_MONTHS[m].slice(0, 3))
    const longLabel = (d) => fmt(fmtLong, d, keyOf(d))
    const shortLabel = (d) => fmt(fmtShort, d, keyOf(d))
    const relLabel = (d) => {
      const diff = dayDiff(today(), d)
      if (fmtRel && Math.abs(diff) < 7) {
        try {
          const s = fmtRel.format(diff, 'day')
          return s.charAt(0).toUpperCase() + s.slice(1)
        } catch (e) {
          // fall through
        }
      }
      if (fmtRel) {
        const abs = Math.abs(diff)
        const sign = diff < 0 ? -1 : 1
        let value = sign * Math.round(abs / 7)
        let unit = 'week'
        if (abs >= 365) {
          value = sign * Math.round(abs / 365)
          unit = 'year'
        } else if (abs >= 45) {
          value = sign * Math.round(abs / 30.44)
          unit = 'month'
        }
        try {
          const s = fmtRel.format(value, unit)
          return s.charAt(0).toUpperCase() + s.slice(1)
        } catch (e) {
          // fall through
        }
      }
      if (diff === 0) return 'Today'
      if (diff === -1) return 'Yesterday'
      if (diff === 1) return 'Tomorrow'
      return diff < 0 ? -diff + ' days ago' : 'In ' + diff + ' days'
    }
    const timeLabel = (ms) => fmt(fmtTime, new Date(ms), '')
    const shortcutLabel = (letter) => (isApple() ? '\u2325\u21e7' + letter : 'Alt+Shift+' + letter)
    const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many)

    ctx.addStyle(CSS)

    // ---- Vault index -------------------------------------------------------
    // Built from listNotes() (in memory) only while the page is open, and rebuilt
    // after vault changes. Content is read for the selected day's daily note only.

    let index = null
    const buildIndex = () => {
      const daily = new Map() // key -> note
      const created = new Map() // key -> [{ note, at }]
      const edited = new Map() // key -> [{ note, at }]
      const active = [] // sorted keys with any activity
      const seen = new Set()
      const push = (map, key, item) => {
        const list = map.get(key)
        if (list) list.push(item)
        else map.set(key, [item])
        if (!seen.has(key)) {
          seen.add(key)
          active.push(key)
        }
      }
      const notes = ctx.vault.listNotes() || []
      for (let i = 0; i < notes.length; i++) {
        const note = notes[i]
        if (!note || !note.id) continue
        const date = parseKey(note.title)
        if (date) {
          const k = keyOf(date)
          const prev = daily.get(k)
          if (!prev || (note.updatedAt || 0) > (prev.updatedAt || 0)) daily.set(k, note)
          if (!seen.has(k)) {
            seen.add(k)
            active.push(k)
          }
        }
        let createdKey = ''
        let createdMs = null
        try {
          createdMs = ctx.vault.createdAt(note.id)
        } catch (e) {
          createdMs = null
        }
        if (typeof createdMs === 'number' && createdMs > 0) {
          createdKey = keyOf(new Date(createdMs))
          push(created, createdKey, { note, at: createdMs })
        }
        if (note.updatedAt) {
          const editedKey = keyOf(new Date(note.updatedAt))
          if (editedKey !== createdKey) push(edited, editedKey, { note, at: note.updatedAt })
        }
      }
      created.forEach((list) => list.sort((a, b) => a.at - b.at))
      edited.forEach((list) => list.sort((a, b) => b.at - a.at))
      active.sort()
      return { daily, created, edited, active }
    }
    const getIndex = () => index || (index = buildIndex())

    // Notes for a day, with the daily note itself left out of the lists.
    const dayInfo = (key) => {
      const idx = getIndex()
      const daily = idx.daily.get(key) || null
      const skip = (list) => (list || []).filter((item) => !daily || item.note.id !== daily.id)
      return { daily, created: skip(idx.created.get(key)), edited: skip(idx.edited.get(key)) }
    }

    const openDay = (key) => {
      Promise.resolve()
        .then(() => ctx.vault.openOrCreateByTitle(key))
        .catch(() => ctx.toast('Could not open ' + key))
    }
    const openNote = (id) => {
      Promise.resolve()
        .then(() => ctx.vault.openNote(id))
        .catch(() => ctx.toast('Could not open that note'))
    }

    const activeDailyDate = () => {
      const id = ctx.vault.getActiveNoteId()
      if (!id) return null
      const notes = ctx.vault.listNotes() || []
      for (let i = 0; i < notes.length; i++) {
        if (notes[i].id === id) return parseKey(notes[i].title)
      }
      return null
    }

    const stepDay = (delta) => {
      const date = activeDailyDate()
      if (!date) {
        ctx.toast('Open a daily note (YYYY-MM-DD) to step between days')
        return
      }
      openDay(keyOf(addDays(date, delta)))
    }

    // ---- Statusbar ---------------------------------------------------------

    const trigger = document.createElement('button')
    trigger.type = 'button'
    trigger.className = 'bn-cal-trigger'
    const triggerText = el('span')
    trigger.append(svgIcon('cal', 14), triggerText)
    let todayKey = ''
    const renderTrigger = () => {
      const now = today()
      todayKey = keyOf(now)
      triggerText.textContent = shortLabel(now)
      trigger.setAttribute('aria-label', 'Open calendar, today is ' + longLabel(now))
      trigger.title = 'Calendar (' + shortcutLabel('C') + ')'
    }
    renderTrigger()
    trigger.addEventListener('click', () => ctx.openView(VIEW))
    ctx.registerStatusItem(trigger)

    // ---- The page ----------------------------------------------------------

    let current = null // the mounted page's API while open
    let uid = 0

    const mount = (container, handle) => {
      uid++
      const titleId = 'bn-cal-title-' + uid
      const start = activeDailyDate() || today()
      let sel = start
      let view = makeDate(start.getFullYear(), start.getMonth(), 1)
      let jumpYear = view.getFullYear()
      let disposed = false
      let previewToken = 0
      const previews = new Map() // note id -> { rev, summary }
      index = null

      const root = el('div', 'bn-cal')
      root.setAttribute('data-size', 'narrow')
      const layout = el('div', 'bn-cal-layout')
      const main = el('section', 'bn-cal-main')
      main.setAttribute('aria-label', 'Month')

      // Bar
      const bar = el('div', 'bn-cal-bar')
      const heading = el('div', 'bn-cal-heading')
      const titleBtn = el('button', 'bn-cal-title')
      titleBtn.type = 'button'
      titleBtn.setAttribute('aria-expanded', 'false')
      titleBtn.title = 'Jump to a month'
      const titleText = el('span')
      titleText.id = titleId
      titleBtn.append(titleText, svgIcon('down', 18))
      const sum = el('p', 'bn-cal-sum')
      heading.append(titleBtn)
      const iconBtn = (name, label, onClick) => {
        const b = el('button', 'bn-cal-btn is-icon')
        b.type = 'button'
        b.setAttribute('aria-label', label)
        b.title = label
        b.append(svgIcon(name, 18))
        b.addEventListener('click', onClick)
        return b
      }
      const prevBtn = iconBtn('left', 'Previous month (Page Up)', () => moveTo(addMonths(sel, -1), false))
      const nextBtn = iconBtn('right', 'Next month (Page Down)', () => moveTo(addMonths(sel, 1), false))
      const todayBtn = el('button', 'bn-cal-btn is-outline', 'Today')
      todayBtn.type = 'button'
      todayBtn.title = 'Go to today (T)'
      todayBtn.addEventListener('click', () => moveTo(today(), false))
      const nav = el('div', 'bn-cal-nav')
      nav.append(prevBtn, todayBtn, nextBtn)
      bar.append(heading, nav)

      // Month and year jump panel
      const jump = el('div', 'bn-cal-jump')
      jump.hidden = true
      jump.setAttribute('role', 'group')
      jump.setAttribute('aria-label', 'Jump to month')
      const yearRow = el('div', 'bn-cal-year')
      const yearLabel = el('span', 'bn-cal-year-label')
      yearLabel.setAttribute('aria-live', 'polite')
      const yearPrev = iconBtn('left', 'Previous year', () => {
        jumpYear--
        renderJump()
      })
      const yearNext = iconBtn('right', 'Next year', () => {
        jumpYear++
        renderJump()
      })
      yearRow.append(yearPrev, yearLabel, yearNext)
      const months = el('div', 'bn-cal-months')
      jump.append(yearRow, months)

      // Grid
      const table = el('table', 'bn-cal-grid')
      table.setAttribute('role', 'grid')
      table.setAttribute('aria-labelledby', titleId)
      const colgroup = el('colgroup')
      const thead = el('thead')
      const headRow = el('tr')
      headRow.setAttribute('role', 'row')
      thead.append(headRow)
      const tbody = el('tbody')
      table.append(colgroup, thead, tbody)

      // Footer
      const foot = el('div', 'bn-cal-foot')
      const legend = el('div', 'bn-cal-legend')
      legend.setAttribute('aria-hidden', 'true')
      const legendItem = (cls, text) => {
        const s = el('span')
        s.append(el('i', 'bn-cal-dot ' + cls), document.createTextNode(text))
        return s
      }
      legend.append(legendItem('is-daily', 'Daily note'), legendItem('is-new', 'Created'), legendItem('is-edit', 'Edited'))
      const opts = el('div', 'bn-cal-settings')
      opts.setAttribute('role', 'group')
      opts.setAttribute('aria-label', 'Calendar settings')
      const seg = el('div', 'bn-cal-seg')
      const segGroup = el('div', 'bn-cal-seg-group')
      segGroup.setAttribute('role', 'group')
      segGroup.setAttribute('aria-label', 'First day of the week')
      const chip = (dow) => {
        const b = el('button', 'bn-cal-chip', weekdayShort(dow))
        b.type = 'button'
        b.setAttribute('aria-label', 'Weeks start on ' + weekdayLong(dow))
        b.addEventListener('click', () => {
          if (weekStart === dow) return
          weekStart = dow
          ctx.storage.set('weekStart', String(dow))
          renderAll(false)
        })
        return b
      }
      const segMon = chip(1)
      const segSun = chip(0)
      segGroup.append(segMon, segSun)
      seg.append(el('span', '', 'Week starts'), segGroup)
      const weeksBtn = el('button', 'bn-cal-check')
      weeksBtn.type = 'button'
      weeksBtn.append(el('span', 'bn-cal-box'), document.createTextNode('Week numbers'))
      weeksBtn.addEventListener('click', () => {
        showWeeks = !showWeeks
        ctx.storage.set('weekNumbers', showWeeks ? '1' : '0')
        renderAll(false)
      })
      opts.append(seg, weeksBtn)
      foot.append(legend)

      main.append(bar, sum, jump, table, foot)

      // Agenda
      const agenda = el('section', 'bn-cal-agenda')
      agenda.setAttribute('aria-label', 'Selected day')

      layout.append(main, agenda, opts)
      root.append(layout)
      container.append(root)

      // ---- Rendering -------------------------------------------------------

      const cellFor = (key) => tbody.querySelector('[data-key="' + key + '"]')
      const gridHasFocus = () => !!(document.activeElement && tbody.contains(document.activeElement))

      const describe = (date, info, isToday) => {
        const parts = [longLabel(date)]
        if (isToday) parts.push('today')
        parts.push(info.daily ? 'daily note' : 'no daily note')
        if (info.created.length) parts.push(plural(info.created.length, 'note created', 'notes created'))
        if (info.edited.length) parts.push(plural(info.edited.length, 'note edited', 'notes edited'))
        return parts.join(', ')
      }

      const fillDots = (dots, info) => {
        dots.textContent = ''
        const kinds = []
        if (info.daily) kinds.push('is-daily')
        for (let i = 0; i < info.created.length; i++) kinds.push('is-new')
        for (let i = 0; i < info.edited.length; i++) kinds.push('is-edit')
        const shown = kinds.length > MAX_DOTS + 1 ? MAX_DOTS : kinds.length
        for (let i = 0; i < shown; i++) dots.append(el('i', 'bn-cal-dot ' + kinds[i]))
        if (shown < kinds.length) dots.append(el('span', 'bn-cal-more', '+'))
      }

      const renderHead = () => {
        headRow.textContent = ''
        colgroup.textContent = ''
        if (showWeeks) {
          colgroup.append(el('col', 'bn-cal-wkcol'))
          const th = el('th', 'bn-cal-wk', 'Wk')
          th.setAttribute('role', 'columnheader')
          th.setAttribute('aria-label', 'Week number')
          headRow.append(th)
        }
        for (let i = 0; i < 7; i++) {
          colgroup.append(el('col'))
          const dow = (weekStart + i) % 7
          const th = el('th', '', weekdayShort(dow))
          th.setAttribute('role', 'columnheader')
          th.setAttribute('abbr', weekdayLong(dow))
          th.setAttribute('aria-label', weekdayLong(dow))
          headRow.append(th)
        }
        segMon.setAttribute('aria-pressed', String(weekStart === 1))
        segSun.setAttribute('aria-pressed', String(weekStart === 0))
        weeksBtn.setAttribute('aria-pressed', String(showWeeks))
      }

      const renderSummary = () => {
        const idx = getIndex()
        const y = view.getFullYear()
        const m = view.getMonth()
        const prefix = y + '-' + pad(m + 1) + '-'
        let dailyCount = 0
        const touched = new Set()
        const n = daysInMonth(y, m)
        for (let d = 1; d <= n; d++) {
          const k = prefix + pad(d)
          if (idx.daily.has(k)) dailyCount++
          const c = idx.created.get(k)
          const e = idx.edited.get(k)
          if (c) for (let i = 0; i < c.length; i++) touched.add(c[i].note.id)
          if (e) for (let i = 0; i < e.length; i++) touched.add(e[i].note.id)
        }
        sum.textContent = dailyCount || touched.size
          ? plural(dailyCount, 'daily note', 'daily notes') + ' \u00b7 ' + plural(touched.size, 'note', 'notes') + ' written or edited'
          : 'Nothing written this month'
      }

      const renderGrid = () => {
        titleText.textContent = monthYear(view)
        renderSummary()
        const refocus = gridHasFocus()
        tbody.textContent = ''
        const offset = (view.getDay() - weekStart + 7) % 7
        const first = addDays(view, -offset)
        const month = view.getMonth()
        const selKey = keyOf(sel)
        const nowKey = keyOf(today())
        // Only the weeks the month touches; a sixth empty row costs a lot on phones.
        const weeks = Math.ceil((offset + daysInMonth(view.getFullYear(), month)) / 7)
        for (let row = 0; row < weeks; row++) {
          const tr = el('tr')
          tr.setAttribute('role', 'row')
          if (showWeeks) {
            const monday = addDays(first, row * 7 + (weekStart === 1 ? 0 : 1))
            const week = isoWeek(monday)
            const th = el('th', 'bn-cal-wk', String(week))
            th.setAttribute('role', 'rowheader')
            th.setAttribute('aria-label', 'Week ' + week)
            tr.append(th)
          }
          for (let col = 0; col < 7; col++) {
            const date = addDays(first, row * 7 + col)
            const key = keyOf(date)
            const info = dayInfo(key)
            const td = el('td', 'bn-cal-td')
            td.setAttribute('role', 'gridcell')
            td.setAttribute('data-key', key)
            const isSel = key === selKey
            const isToday = key === nowKey
            td.tabIndex = isSel ? 0 : -1
            td.setAttribute('aria-selected', String(isSel))
            if (isSel) td.classList.add('is-sel')
            if (isToday) {
              td.classList.add('is-today')
              td.setAttribute('aria-current', 'date')
            }
            if (date.getMonth() !== month) td.classList.add('is-out')
            const dow = date.getDay()
            if (dow === 0 || dow === 6) td.classList.add('is-weekend')
            td.setAttribute('aria-label', describe(date, info, isToday))
            const day = el('div', 'bn-cal-day')
            day.setAttribute('aria-hidden', 'true')
            const dots = el('span', 'bn-cal-dots')
            fillDots(dots, info)
            day.append(el('span', 'bn-cal-num', String(date.getDate())), dots)
            td.append(day)
            tr.append(td)
          }
          tbody.append(tr)
        }
        if (refocus) focusSel()
      }

      const focusSel = () => {
        const cell = cellFor(keyOf(sel))
        if (cell && typeof cell.focus === 'function') {
          try {
            cell.focus({ preventScroll: false })
          } catch (e) {
            cell.focus()
          }
        }
      }

      const row = (item, meta, kind) => {
        const li = el('li')
        const b = el('button', 'bn-cal-row')
        b.type = 'button'
        b.append(el('i', 'bn-cal-dot ' + kind), el('span', 'bn-cal-row-title', item.note.title || 'Untitled'), el('span', 'bn-cal-row-meta', meta))
        b.title = item.note.title || 'Untitled'
        b.addEventListener('click', () => openNote(item.note.id))
        li.append(b)
        return li
      }

      const section = (label, items, metaOf, kind) => {
        const s = el('div', 'bn-cal-section')
        const h = el('h3', '', label)
        h.append(el('span', 'bn-cal-count', String(items.length)))
        const list = el('ul', 'bn-cal-list')
        for (let i = 0; i < items.length; i++) list.append(row(items[i], metaOf(items[i]), kind))
        s.append(h, list)
        return s
      }

      const fillPreview = (card, summary) => {
        const p = card.querySelector('.bn-cal-preview')
        const tasks = card.querySelector('.bn-cal-tasks')
        if (!p || !tasks) return
        p.classList.remove('is-loading')
        if (summary.preview.length) {
          p.classList.remove('is-empty')
          p.textContent = summary.preview.join(' \u2014 ')
        } else {
          p.classList.add('is-empty')
          p.textContent = 'Empty so far.'
        }
        tasks.textContent = ''
        if (summary.open) tasks.append(el('span', 'is-open', plural(summary.open, 'open task', 'open tasks')))
        if (summary.done) tasks.append(el('span', '', summary.done + ' done'))
        tasks.hidden = !summary.open && !summary.done
      }

      const nearest = (key) => {
        const keys = getIndex().active
        let before = null
        let after = null
        for (let i = 0; i < keys.length; i++) {
          if (keys[i] < key) before = keys[i]
          else if (keys[i] > key) {
            after = keys[i]
            break
          }
        }
        return { before, after }
      }

      const renderAgenda = () => {
        const key = keyOf(sel)
        const info = dayInfo(key)
        agenda.textContent = ''
        const diff = dayDiff(today(), sel)
        const when = el('p', 'bn-cal-when' + (diff === 0 ? ' is-today' : ''), relLabel(sel) + (sel.getFullYear() !== today().getFullYear() ? ' \u00b7 ' + sel.getFullYear() : ''))
        const date = el('h2', 'bn-cal-date', fmt(fmtDayTitle, sel, longLabel(sel)))
        agenda.append(when, date)

        if (info.daily) {
          const note = info.daily
          const card = el('button', 'bn-cal-card')
          card.type = 'button'
          card.setAttribute('aria-label', 'Open daily note ' + key)
          const head = el('div', 'bn-cal-card-head')
          const label = el('span', 'bn-cal-card-label')
          label.append(el('i', 'bn-cal-dot is-daily'), document.createTextNode('Daily note'))
          const open = el('span', 'bn-cal-card-open', 'Open')
          open.append(svgIcon('arrow', 14))
          head.append(label, open)
          const p = el('p', 'bn-cal-preview is-loading', 'Loading\u2026')
          const tasks = el('div', 'bn-cal-tasks')
          tasks.hidden = true
          card.append(head, p, tasks)
          card.addEventListener('click', () => openNote(note.id))
          agenda.append(card)
          const cached = previews.get(note.id)
          if (cached && cached.rev === note.rev) {
            fillPreview(card, cached.summary)
          } else {
            const token = ++previewToken
            Promise.resolve()
              .then(() => ctx.vault.readNote(note.id))
              .then((content) => {
                const summary = summarize(content, note.title)
                previews.set(note.id, { rev: note.rev, summary })
                if (!disposed && token === previewToken) fillPreview(card, summary)
              })
              .catch(() => {
                if (!disposed && token === previewToken) fillPreview(card, { preview: [], open: 0, done: 0 })
              })
          }
        } else {
          const box = el('div', 'bn-cal-missing')
          box.append(el('p', '', diff > 0 ? 'No daily note yet. Plan this day ahead?' : 'No daily note for this day.'))
          const create = el('button', 'bn-cal-primary')
          create.type = 'button'
          create.append(svgIcon('plus', 16), document.createTextNode('Create daily note'))
          create.title = 'Create ' + key + ' (Enter)'
          create.addEventListener('click', () => openDay(key))
          box.append(create)
          agenda.append(box)
        }

        if (info.created.length) {
          agenda.append(section('Created', info.created, (item) => timeLabel(item.at), 'is-new'))
        }
        if (info.edited.length) {
          agenda.append(section('Last edited', info.edited, (item) => timeLabel(item.at), 'is-edit'))
        }
        if (!info.created.length && !info.edited.length) {
          const empty = el('div', 'bn-cal-empty')
          empty.append(el('p', '', info.daily ? 'No other notes were created or edited this day.' : 'No notes were created or edited this day.'))
          const near = nearest(key)
          if (near.before || near.after) {
            const row2 = el('div', 'bn-cal-near')
            const go = (k, label, icon, iconFirst) => {
              const d = parseKey(k)
              const b = el('button', 'bn-cal-btn')
              b.type = 'button'
              b.setAttribute('aria-label', label + ' day with notes, ' + longLabel(d))
              const text = document.createTextNode(shortLabel(d) + (d.getFullYear() !== sel.getFullYear() ? ' ' + d.getFullYear() : ''))
              if (iconFirst) b.append(svgIcon(icon, 16), text)
              else b.append(text, svgIcon(icon, 16))
              b.addEventListener('click', () => moveTo(d, false))
              return b
            }
            if (near.before) row2.append(go(near.before, 'Previous', 'left', true))
            if (near.after) row2.append(go(near.after, 'Next', 'right', false))
            empty.append(row2)
          }
          agenda.append(empty)
        }
      }

      const renderJump = () => {
        yearLabel.textContent = String(jumpYear)
        months.textContent = ''
        const idx = getIndex()
        const now = today()
        for (let m = 0; m < 12; m++) {
          const prefix = jumpYear + '-' + pad(m + 1) + '-'
          let count = 0
          const n = daysInMonth(jumpYear, m)
          for (let d = 1; d <= n; d++) if (idx.daily.has(prefix + pad(d))) count++
          const b = el('button', 'bn-cal-month')
          b.type = 'button'
          if (jumpYear === now.getFullYear() && m === now.getMonth()) b.classList.add('is-now')
          if (jumpYear === view.getFullYear() && m === view.getMonth()) b.setAttribute('aria-current', 'true')
          const name = monthYear(makeDate(jumpYear, m, 1))
          b.setAttribute('aria-label', name + (count ? ', ' + plural(count, 'daily note', 'daily notes') : ''))
          b.append(el('span', 'bn-cal-month-name', monthShort(m)), el('span', 'bn-cal-month-count', count ? count + ' daily' : '\u00a0'))
          b.addEventListener('click', () => {
            const target = makeDate(jumpYear, m, Math.min(sel.getDate(), daysInMonth(jumpYear, m)))
            setJump(false)
            moveTo(target, false)
            titleBtn.focus()
          })
          months.append(b)
        }
      }

      const setJump = (open) => {
        jump.hidden = !open
        table.hidden = open
        titleBtn.setAttribute('aria-expanded', String(open))
        if (open) {
          jumpYear = view.getFullYear()
          renderJump()
          const cur = months.querySelector('[aria-current="true"]')
          if (cur) cur.focus()
        }
      }
      titleBtn.addEventListener('click', () => setJump(jump.hidden))

      const renderAll = (keepFocus) => {
        renderHead()
        renderGrid()
        renderAgenda()
        if (keepFocus) focusSel()
      }

      // Selects a day, switching month when needed.
      function moveTo(date, focus) {
        const prevKey = keyOf(sel)
        sel = date
        if (!jump.hidden) setJump(false)
        if (!sameMonth(date, view)) {
          view = makeDate(date.getFullYear(), date.getMonth(), 1)
          renderGrid()
        } else if (prevKey !== keyOf(date)) {
          const prev = cellFor(prevKey)
          if (prev) {
            prev.tabIndex = -1
            prev.setAttribute('aria-selected', 'false')
            prev.classList.remove('is-sel')
          }
          const next = cellFor(keyOf(date))
          if (next) {
            next.tabIndex = 0
            next.setAttribute('aria-selected', 'true')
            next.classList.add('is-sel')
          }
        }
        if (prevKey !== keyOf(date)) renderAgenda()
        if (focus) focusSel()
      }

      // ---- Events ----------------------------------------------------------

      tbody.addEventListener('click', (e) => {
        const cell = e.target && e.target.closest ? e.target.closest('[data-key]') : null
        const date = cell ? parseKey(cell.getAttribute('data-key')) : null
        if (date) moveTo(date, true)
      })
      tbody.addEventListener('dblclick', (e) => {
        const cell = e.target && e.target.closest ? e.target.closest('[data-key]') : null
        const key = cell ? cell.getAttribute('data-key') : ''
        if (parseKey(key)) openDay(key)
      })

      const isTyping = (t) => {
        if (!t || !t.tagName) return false
        const tag = t.tagName
        return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !!t.isContentEditable
      }
      const page = (container.closest && container.closest('.blinknote-view-page')) || container
      const rtl = () => {
        try {
          return window.getComputedStyle(root).direction === 'rtl'
        } catch (err) {
          return false
        }
      }

      // Esc closes the month picker first; the page closes on the next Esc.
      const onRootKey = (e) => {
        if ((e.key === 'Escape' || e.key === 'Esc') && !jump.hidden) {
          e.preventDefault()
          setJump(false)
          titleBtn.focus()
        }
      }
      root.addEventListener('keydown', onRootKey)

      // Listens on the whole page so the keys also work while the page title has focus.
      const onPageKey = (e) => {
        if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || isTyping(e.target)) return
        if (!jump.hidden && jump.contains(e.target)) return
        const t = e.target
        const inGrid = !!(t && tbody.contains(t))
        const onPage = inGrid || t === page || (t && t.tagName === 'H1' && page.contains(t)) || t === document.body
        const dow = (sel.getDay() - weekStart + 7) % 7
        let next = null
        switch (e.key) {
          case 'PageUp': next = addMonths(sel, e.shiftKey ? -12 : -1); break
          case 'PageDown': next = addMonths(sel, e.shiftKey ? 12 : 1); break
          case 't':
          case 'T':
            if (e.shiftKey) return
            next = today()
            break
          default:
            if (!onPage) return
            switch (e.key) {
              case 'ArrowLeft': next = addDays(sel, rtl() ? 1 : -1); break
              case 'ArrowRight': next = addDays(sel, rtl() ? -1 : 1); break
              case 'ArrowUp': next = addDays(sel, -7); break
              case 'ArrowDown': next = addDays(sel, 7); break
              case 'Home': next = addDays(sel, -dow); break
              case 'End': next = addDays(sel, 6 - dow); break
              case 'Enter':
              case ' ':
              case 'Spacebar':
                e.preventDefault()
                openDay(keyOf(sel))
                return
              default:
                return
            }
        }
        e.preventDefault()
        moveTo(next, true)
      }
      page.addEventListener('keydown', onPageKey)

      // Two columns once the page itself is wide enough (not the window).
      const sizeFor = (w) => (w >= 860 ? 'wide' : w >= 560 ? 'mid' : 'narrow')
      const applySize = (w) => {
        if (!w) return
        const size = sizeFor(w)
        if (root.getAttribute('data-size') !== size) root.setAttribute('data-size', size)
      }
      let ro = null
      if (typeof ResizeObserver === 'function') {
        ro = new ResizeObserver((entries) => {
          const entry = entries[entries.length - 1]
          applySize(entry && entry.contentRect ? entry.contentRect.width : root.clientWidth)
        })
        ro.observe(root)
      }
      const onWinResize = () => applySize(root.clientWidth)
      if (!ro) window.addEventListener('resize', onWinResize)
      applySize(container.clientWidth || root.clientWidth)

      renderAll(false)

      // ---- Live updates ----------------------------------------------------

      let pending = null
      const api = {
        close: () => handle.close(),
        refresh: () => {
          if (pending) return
          pending = ctx.setTimeout(() => {
            pending = null
            if (disposed) return
            index = null
            renderGrid()
            if (jump.hidden) renderAgenda()
            else renderJump()
          }, 150)
        },
        rollover: (oldKey) => {
          // Follow the new day if the old today was still selected.
          if (keyOf(sel) === oldKey) {
            const now = today()
            sel = now
            view = makeDate(now.getFullYear(), now.getMonth(), 1)
          }
          renderGrid()
          renderAgenda()
        },
      }
      current = api

      return () => {
        disposed = true
        if (pending) pending()
        pending = null
        if (ro) ro.disconnect()
        else window.removeEventListener('resize', onWinResize)
        page.removeEventListener('keydown', onPageKey)
        root.removeEventListener('keydown', onRootKey)
        root.remove()
        if (current === api) current = null
        index = null
      }
    }

    ctx.registerView({
      id: VIEW,
      title: 'Calendar',
      icon: 'calendar',
      render: (container, handle) => mount(container, handle),
    })

    ctx.onVaultChange(() => {
      if (current) current.refresh()
    })

    ctx.setInterval(() => {
      const oldKey = todayKey
      if (keyOf(today()) === oldKey) return
      renderTrigger()
      if (current) current.rollover(oldKey)
    }, 30000)

    // ---- Commands ----------------------------------------------------------

    const toggle = () => {
      if (current) current.close()
      else ctx.openView(VIEW)
    }
    ctx.registerShortcut('alt+shift+c', toggle)
    ctx.registerShortcut('alt+shift+h', () => stepDay(-1))
    ctx.registerShortcut('alt+shift+l', () => stepDay(1))

    ctx.registerActions(() => {
      const items = [{
        icon: 'calendar',
        title: 'Open calendar',
        keywords: 'calendar month daily notes date journal agenda',
        meta: shortcutLabel('C'),
        run: () => ctx.openView(VIEW),
      }]
      const date = activeDailyDate()
      if (date) {
        items.push({
          icon: 'arrowLeft',
          title: 'Previous day',
          keywords: 'daily note yesterday previous calendar',
          meta: keyOf(addDays(date, -1)) + '  ' + shortcutLabel('H'),
          run: () => stepDay(-1),
        }, {
          icon: 'chevronRight',
          title: 'Next day',
          keywords: 'daily note tomorrow next calendar',
          meta: keyOf(addDays(date, 1)) + '  ' + shortcutLabel('L'),
          run: () => stepDay(1),
        })
      }
      return items
    })
  },
}
