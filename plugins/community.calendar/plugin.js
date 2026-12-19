// Calendar for Blink Note.
// A compact month calendar for daily notes (notes titled YYYY-MM-DD), opened from
// the statusbar, the actions palette (Cmd/Ctrl+K) or Alt+Shift+C.

const ID = 'community.calendar'
const DAY_MS = 86400000
const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const SHEET_QUERY = '(max-width: 720px), (pointer: coarse) and (max-height: 560px)'
const SUNDAY_FIRST_REGIONS = ['US', 'CA', 'MX', 'BR', 'JP', 'KR', 'TW', 'HK', 'PH', 'IL', 'IN', 'ZA', 'SA', 'PE', 'CO', 'VE', 'GT', 'DO', 'PR', 'TH']

const pad = (n) => (n < 10 ? '0' : '') + n
const keyOf = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
// Dates are built from local calendar parts at noon, so DST shifts never move the day.
const makeDate = (y, m, d) => new Date(y, m, d, 12)
const addDays = (d, n) => makeDate(d.getFullYear(), d.getMonth(), d.getDate() + n)
const daysInMonth = (y, m) => new Date(y, m + 1, 0, 12).getDate()
const addMonths = (d, n) => {
  const first = makeDate(d.getFullYear(), d.getMonth() + n, 1)
  const y = first.getFullYear()
  const m = first.getMonth()
  return makeDate(y, m, Math.min(d.getDate(), daysInMonth(y, m)))
}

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

const CSS = `
.bnc-trigger {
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
  font-size: 12px;
  font-weight: 400;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  white-space: nowrap;
}
.bnc-trigger:hover,
.bnc-trigger[aria-expanded='true'] {
  color: var(--blinknote-text);
  background: var(--blinknote-item-hover);
}
.bnc-trigger:focus-visible {
  outline: 2px solid var(--blinknote-accent);
  outline-offset: 1px;
}
.bnc-glyph {
  box-sizing: border-box;
  width: 12px;
  height: 12px;
  border: 1px solid currentColor;
  border-top-width: 3px;
  flex-shrink: 0;
}
.bnc-root {
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: var(--blinknote-z-floating);
  pointer-events: none;
}
.bnc-backdrop {
  display: none;
}
.bnc-panel {
  position: absolute;
  box-sizing: border-box;
  width: 332px;
  max-width: calc(100vw - 16px);
  padding: 12px;
  border: 1px solid var(--blinknote-border);
  border-radius: var(--blinknote-radius-lg);
  background: var(--blinknote-surface-elevated);
  color: var(--blinknote-text);
  box-shadow: var(--blinknote-shadow-lg);
  font-family: var(--blinknote-font-ui);
  pointer-events: auto;
  -webkit-user-select: none;
  user-select: none;
  -webkit-tap-highlight-color: transparent;
}
.bnc-root[data-layout='sheet'] {
  pointer-events: auto;
}
.bnc-root[data-layout='sheet'] .bnc-backdrop {
  display: block;
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  background: var(--blinknote-backdrop);
}
.bnc-root[data-layout='sheet'] .bnc-panel {
  left: 0;
  right: 0;
  bottom: 0;
  width: auto;
  max-width: 440px;
  max-height: 100%;
  overflow-y: auto;
  margin: 0 auto;
  padding: 8px 12px calc(14px + env(safe-area-inset-bottom, 0px));
  border-bottom: 0;
  border-radius: var(--blinknote-radius-xl) var(--blinknote-radius-xl) 0 0;
}
.bnc-grabber {
  display: none;
}
.bnc-root[data-layout='sheet'] .bnc-grabber {
  display: block;
  width: 36px;
  height: 4px;
  margin: 0 auto 8px;
  border-radius: var(--blinknote-radius-pill);
  background: var(--blinknote-border-strong);
}
.bnc-head {
  display: flex;
  align-items: center;
  gap: 2px;
  margin: 0 0 6px;
}
.bnc-title {
  flex: 1;
  min-width: 0;
  padding: 0 6px;
  font-size: 14px;
  font-weight: 600;
  color: var(--blinknote-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.bnc-btn {
  appearance: none;
  -webkit-appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 36px;
  height: 36px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--blinknote-radius-sm);
  background: transparent;
  color: var(--blinknote-text-secondary);
  font-family: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
}
.bnc-btn.bnc-arrow {
  padding: 0;
  font-size: 18px;
  font-weight: 400;
}
.bnc-btn:hover {
  background: var(--blinknote-item-hover);
  color: var(--blinknote-text);
}
.bnc-btn:focus-visible,
.bnc-cell:focus-visible {
  outline: 2px solid var(--blinknote-accent);
  outline-offset: -2px;
}
.bnc-btn[aria-pressed='true'] {
  background: var(--blinknote-item-active);
  color: var(--blinknote-item-active-text);
}
.bnc-grid {
  width: 100%;
  border-collapse: collapse;
  border-spacing: 0;
  table-layout: fixed;
}
.bnc-grid th {
  height: 24px;
  padding: 0;
  font-size: 11px;
  font-weight: 500;
  color: var(--blinknote-text-muted);
  text-align: center;
  overflow: hidden;
  white-space: nowrap;
}
.bnc-grid .bnc-wk-col {
  width: 30px;
}
.bnc-grid th.bnc-wk {
  font-size: 11px;
  font-weight: 400;
  color: var(--blinknote-text-faint);
  font-variant-numeric: tabular-nums;
}
.bnc-cell {
  position: relative;
  height: 40px;
  padding: 0;
  text-align: center;
  vertical-align: middle;
  cursor: pointer;
  outline: none;
}
.bnc-day {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  width: 38px;
  max-width: 100%;
  height: 38px;
  margin: 1px auto;
  border-radius: var(--blinknote-radius-sm);
  font-size: 14px;
  font-weight: 400;
  font-variant-numeric: tabular-nums;
  line-height: 1;
  color: var(--blinknote-text);
}
.bnc-dot {
  width: 4px;
  height: 4px;
  margin-top: 4px;
  border-radius: var(--blinknote-radius-pill);
  background: transparent;
}
.bnc-cell.is-outside .bnc-day {
  color: var(--blinknote-text-faint);
}
.bnc-cell:hover .bnc-day {
  background: var(--blinknote-item-hover);
}
.bnc-cell.has-note .bnc-dot {
  background: var(--blinknote-text-muted);
}
.bnc-cell.is-active .bnc-day {
  background: var(--blinknote-item-active);
  color: var(--blinknote-item-active-text);
  font-weight: 600;
}
.bnc-cell.is-today .bnc-day {
  background: var(--blinknote-accent-soft);
  color: var(--blinknote-accent);
  font-weight: 600;
}
.bnc-cell.is-today.has-note .bnc-dot {
  background: var(--blinknote-accent);
}
.bnc-cell.is-today.is-active .bnc-day {
  box-shadow: inset 0 0 0 1px var(--blinknote-accent);
}
.bnc-cell[aria-selected='true'] .bnc-day {
  box-shadow: inset 0 0 0 1px var(--blinknote-border-strong);
}
.bnc-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin: 8px 0 0;
  padding: 8px 0 0;
  border-top: 1px solid var(--blinknote-border-soft);
  flex-wrap: wrap;
  font-size: 12px;
  color: var(--blinknote-text-muted);
}
.bnc-seg {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.bnc-seg-label {
  padding: 0 4px 0 2px;
}
.bnc-foot .bnc-btn {
  height: 32px;
  min-width: 32px;
  padding: 0 8px;
}
.bnc-sr {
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
@media (max-width: 720px), (pointer: coarse) and (max-height: 560px) {
  .bnc-trigger {
    min-height: 48px;
    min-width: 48px;
    justify-content: center;
    margin: 0;
    color: var(--blinknote-text-secondary);
  }
}
@media (pointer: coarse) {
  .bnc-cell {
    height: 44px;
  }
  .bnc-day {
    width: 42px;
    height: 42px;
  }
  .bnc-btn {
    min-width: 44px;
    height: 44px;
  }
  .bnc-foot .bnc-btn {
    height: 40px;
    min-width: 40px;
  }
}
@media (prefers-reduced-motion: no-preference) {
  .bnc-root[data-layout='sheet'] .bnc-panel {
    animation: bnc-rise var(--blinknote-dur-base, 180ms) ease-out;
  }
}
@keyframes bnc-rise {
  from { transform: translateY(24px); opacity: 0; }
  to { transform: none; opacity: 1; }
}
`

export default {
  kind: 'plugin',
  id: ID,
  name: 'Calendar',
  description: 'Month calendar for daily notes: dots on days with a note, keyboard navigation, previous/next day.',
  version: '1.0.0',
  apiVersion: 1,

  activate(ctx) {
    const store = {
      weekStart: ctx.storage.get('weekStart'),
      weekNumbers: ctx.storage.get('weekNumbers') === '1',
    }
    let weekStart = store.weekStart === '0' ? 0 : store.weekStart === '1' ? 1 : localeWeekStart()
    let showWeeks = store.weekNumbers

    const fmtMonth = formatter({ month: 'long', year: 'numeric' })
    const fmtShort = formatter({ month: 'short', day: 'numeric' })
    const fmtLong = formatter({ weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })
    const fmtWeekdayShort = formatter({ weekday: 'short' })
    const fmtWeekdayLong = formatter({ weekday: 'long' })
    const FALLBACK_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
    const FALLBACK_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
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
    const monthLabel = (d) => fmt(fmtMonth, d, FALLBACK_MONTHS[d.getMonth()] + ' ' + d.getFullYear())
    const longLabel = (d) => fmt(fmtLong, d, keyOf(d))
    const shortcutLabel = (letter) => (isApple() ? '\u2325\u21e7' + letter : 'Alt+Shift+' + letter)

    ctx.addStyle(CSS)

    // ---- Vault state -------------------------------------------------------

    let noteDays = null
    const dailyKeys = () => {
      if (noteDays) return noteDays
      noteDays = new Set()
      const notes = ctx.vault.listNotes() || []
      for (let i = 0; i < notes.length; i++) {
        const date = parseKey(notes[i].title)
        if (date) noteDays.add(keyOf(date))
      }
      return noteDays
    }
    const activeKey = () => {
      const id = ctx.vault.getActiveNoteId()
      const notes = ctx.vault.listNotes() || []
      for (let i = 0; i < notes.length; i++) {
        if (notes[i].id === id) {
          const date = parseKey(notes[i].title)
          return date ? keyOf(date) : ''
        }
      }
      return ''
    }

    const openDay = (key) => {
      Promise.resolve()
        .then(() => ctx.vault.openOrCreateByTitle(key))
        .catch(() => ctx.toast('Could not open ' + key))
    }

    const stepDay = (delta) => {
      const date = parseKey(activeKey())
      if (!date) {
        ctx.toast('Open a daily note (YYYY-MM-DD) to step between days')
        return
      }
      openDay(keyOf(addDays(date, delta)))
    }

    // ---- Statusbar trigger -------------------------------------------------

    const trigger = document.createElement('button')
    trigger.type = 'button'
    trigger.className = 'bnc-trigger'
    trigger.setAttribute('aria-haspopup', 'dialog')
    trigger.setAttribute('aria-expanded', 'false')
    const glyph = document.createElement('span')
    glyph.className = 'bnc-glyph'
    glyph.setAttribute('aria-hidden', 'true')
    const triggerText = document.createElement('span')
    trigger.append(glyph, triggerText)
    let todayKey = ''
    const renderTrigger = () => {
      const now = new Date()
      todayKey = keyOf(now)
      triggerText.textContent = fmt(fmtShort, now, todayKey)
      const label = 'Calendar, today is ' + longLabel(now)
      trigger.setAttribute('aria-label', label)
      trigger.title = 'Calendar (' + shortcutLabel('C') + ')'
    }
    renderTrigger()
    trigger.addEventListener('click', () => {
      if (root) close(true)
      else open()
    })
    ctx.registerStatusItem(trigger)

    // ---- Popover -----------------------------------------------------------

    let root = null
    let panel = null
    let titleEl = null
    let gridBody = null
    let gridHeadRow = null
    let colgroup = null
    let segMon = null
    let segSun = null
    let weeksBtn = null
    let view = null // first of the shown month
    let focusDate = null
    let returnFocus = null
    let outsideEvent = ''

    const isSheet = () => {
      try {
        return !!(window.matchMedia && window.matchMedia(SHEET_QUERY).matches)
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

    const button = (cls, text, label, onClick) => {
      const b = el('button', 'bnc-btn' + (cls ? ' ' + cls : ''), text)
      b.type = 'button'
      if (label) {
        b.setAttribute('aria-label', label)
        b.title = label
      }
      b.addEventListener('click', onClick)
      return b
    }

    const cellFor = (key) => (gridBody ? gridBody.querySelector('[data-key="' + key + '"]') : null)

    const describe = (cell) => {
      const date = parseKey(cell.getAttribute('data-key'))
      if (!date) return
      let label = longLabel(date)
      if (cell.classList.contains('is-today')) label += ', today'
      if (cell.classList.contains('is-active')) label += ', open now'
      label += cell.classList.contains('has-note') ? ', has a daily note' : ', no note yet'
      cell.setAttribute('aria-label', label)
    }

    // Updates dots, today and the active day in place, without touching focus.
    const refreshMarks = () => {
      if (!gridBody) return
      const keys = dailyKeys()
      const active = activeKey()
      const today = keyOf(new Date())
      const cells = gridBody.querySelectorAll('[data-key]')
      for (let i = 0; i < cells.length; i++) {
        const cell = cells[i]
        const key = cell.getAttribute('data-key')
        cell.classList.toggle('has-note', keys.has(key))
        cell.classList.toggle('is-today', key === today)
        cell.classList.toggle('is-active', key === active)
        if (key === today) cell.setAttribute('aria-current', 'date')
        else cell.removeAttribute('aria-current')
        describe(cell)
      }
    }

    const renderHead = () => {
      gridHeadRow.textContent = ''
      // Columns are rebuilt rather than hidden: a hidden <col> is not reliable everywhere.
      colgroup.textContent = ''
      if (showWeeks) colgroup.append(el('col', 'bnc-wk-col'))
      if (showWeeks) {
        const th = el('th', 'bnc-wk', 'W')
        th.setAttribute('role', 'columnheader')
        th.setAttribute('scope', 'col')
        th.setAttribute('aria-label', 'Week number')
        gridHeadRow.append(th)
      }
      for (let i = 0; i < 7; i++) {
        const dow = (weekStart + i) % 7
        const th = el('th', '', weekdayShort(dow))
        th.setAttribute('role', 'columnheader')
        th.setAttribute('scope', 'col')
        th.setAttribute('abbr', weekdayLong(dow))
        th.setAttribute('aria-label', weekdayLong(dow))
        gridHeadRow.append(th)
      }
      segMon.setAttribute('aria-pressed', String(weekStart === 1))
      segSun.setAttribute('aria-pressed', String(weekStart === 0))
      weeksBtn.setAttribute('aria-pressed', String(showWeeks))
    }

    const renderGrid = () => {
      titleEl.textContent = monthLabel(view)
      gridBody.textContent = ''
      const offset = (view.getDay() - weekStart + 7) % 7
      const start = addDays(view, -offset)
      const month = view.getMonth()
      const focusKey = keyOf(focusDate)
      for (let row = 0; row < 6; row++) {
        const tr = el('tr')
        tr.setAttribute('role', 'row')
        if (showWeeks) {
          // The Monday carries the ISO week (6 of 7 days in a Sunday-first row).
          const monday = addDays(start, row * 7 + (weekStart === 1 ? 0 : 1))
          const week = isoWeek(monday)
          const th = el('th', 'bnc-wk', String(week))
          th.setAttribute('role', 'rowheader')
          th.setAttribute('scope', 'row')
          th.setAttribute('aria-label', 'Week ' + week)
          tr.append(th)
        }
        for (let col = 0; col < 7; col++) {
          const date = addDays(start, row * 7 + col)
          const key = keyOf(date)
          const td = el('td', 'bnc-cell')
          td.setAttribute('role', 'gridcell')
          td.setAttribute('data-key', key)
          const focused = key === focusKey
          td.tabIndex = focused ? 0 : -1
          td.setAttribute('aria-selected', String(focused))
          if (date.getMonth() !== month) td.classList.add('is-outside')
          const day = el('span', 'bnc-day')
          day.setAttribute('aria-hidden', 'true')
          day.append(el('span', 'bnc-num', String(date.getDate())), el('span', 'bnc-dot'))
          td.append(day)
          tr.append(td)
        }
        gridBody.append(tr)
      }
      refreshMarks()
    }

    const focusCell = () => {
      const cell = cellFor(keyOf(focusDate))
      if (cell && typeof cell.focus === 'function') cell.focus()
    }

    const moveFocus = (date, keepFocus) => {
      const prevKey = keyOf(focusDate)
      focusDate = date
      if (date.getFullYear() !== view.getFullYear() || date.getMonth() !== view.getMonth()) {
        view = makeDate(date.getFullYear(), date.getMonth(), 1)
        renderGrid()
      } else {
        const prev = cellFor(prevKey)
        if (prev) {
          prev.tabIndex = -1
          prev.setAttribute('aria-selected', 'false')
        }
        const next = cellFor(keyOf(date))
        if (next) {
          next.tabIndex = 0
          next.setAttribute('aria-selected', 'true')
        }
      }
      if (keepFocus) focusCell()
    }

    const gridHasFocus = () => !!(gridBody && document.activeElement && gridBody.contains(document.activeElement))

    const showMonth = (delta) => {
      moveFocus(addMonths(focusDate, delta), gridHasFocus())
    }

    const goToday = () => {
      moveFocus(makeDate(new Date().getFullYear(), new Date().getMonth(), new Date().getDate()), true)
    }

    const setWeekStart = (value) => {
      if (weekStart === value) return
      weekStart = value
      ctx.storage.set('weekStart', String(value))
      renderHead()
      renderGrid()
    }

    const toggleWeeks = () => {
      showWeeks = !showWeeks
      ctx.storage.set('weekNumbers', showWeeks ? '1' : '0')
      renderHead()
      renderGrid()
    }

    const onGridKey = (e) => {
      if (!focusDate || e.altKey || e.ctrlKey || e.metaKey) return
      const rtl = (() => {
        try {
          return window.getComputedStyle(panel).direction === 'rtl'
        } catch (err) {
          return false
        }
      })()
      const dow = (focusDate.getDay() - weekStart + 7) % 7
      let next = null
      switch (e.key) {
        case 'ArrowLeft': next = addDays(focusDate, rtl ? 1 : -1); break
        case 'ArrowRight': next = addDays(focusDate, rtl ? -1 : 1); break
        case 'ArrowUp': next = addDays(focusDate, -7); break
        case 'ArrowDown': next = addDays(focusDate, 7); break
        case 'Home': next = addDays(focusDate, -dow); break
        case 'End': next = addDays(focusDate, 6 - dow); break
        case 'PageUp': next = addMonths(focusDate, e.shiftKey ? -12 : -1); break
        case 'PageDown': next = addMonths(focusDate, e.shiftKey ? 12 : 1); break
        case 'Enter':
        case ' ':
        case 'Spacebar':
          e.preventDefault()
          e.stopPropagation()
          choose(keyOf(focusDate))
          return
        default:
          return
      }
      e.preventDefault()
      e.stopPropagation()
      moveFocus(next, true)
    }

    const onPanelKey = (e) => {
      if (e.key === 'Escape' || e.key === 'Esc') {
        e.preventDefault()
        e.stopPropagation()
        close(true)
      }
    }

    const onOutside = (e) => {
      if (!root || !panel) return
      const target = e.target
      if (target && (panel.contains(target) || trigger.contains(target))) return
      // The sheet backdrop closes on its own click, so the tap never lands on the page below.
      if (target && root.contains(target)) return
      close(false)
    }

    const position = () => {
      if (!root || !panel) return
      const sheet = isSheet()
      root.setAttribute('data-layout', sheet ? 'sheet' : 'popover')
      panel.setAttribute('aria-modal', sheet ? 'true' : 'false')
      if (sheet) {
        panel.style.left = ''
        panel.style.top = ''
        return
      }
      const vw = window.innerWidth || 0
      const vh = window.innerHeight || 0
      const pw = panel.offsetWidth || 332
      const ph = panel.offsetHeight || 400
      const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi))
      const r = trigger.isConnected ? trigger.getBoundingClientRect() : null
      let left
      let top
      if (r && r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < vh) {
        left = clamp(r.right - pw, 8, Math.max(8, vw - pw - 8))
        top = r.top - ph - 8
        if (top < 8) top = clamp(r.bottom + 8, 8, Math.max(8, vh - ph - 8))
      } else {
        left = Math.max(8, (vw - pw) / 2)
        top = Math.max(8, (vh - ph) / 2)
      }
      panel.style.left = Math.round(left) + 'px'
      panel.style.top = Math.round(top) + 'px'
    }

    const build = () => {
      root = el('div', 'bnc-root')
      const backdrop = el('div', 'bnc-backdrop')
      backdrop.addEventListener('click', () => close(true))
      panel = el('div', 'bnc-panel')
      panel.setAttribute('role', 'dialog')
      panel.setAttribute('aria-label', 'Calendar')
      panel.addEventListener('keydown', onPanelKey)

      const head = el('div', 'bnc-head')
      titleEl = el('div', 'bnc-title')
      titleEl.id = 'bnc-month-title'
      titleEl.setAttribute('aria-live', 'polite')
      head.append(
        titleEl,
        button('bnc-arrow', '\u2039', 'Previous month', () => showMonth(-1)),
        button('', 'Today', 'Go to today', goToday),
        button('bnc-arrow', '\u203a', 'Next month', () => showMonth(1)),
      )

      const table = el('table', 'bnc-grid')
      table.setAttribute('role', 'grid')
      table.setAttribute('aria-labelledby', 'bnc-month-title')
      colgroup = el('colgroup')
      const thead = el('thead')
      thead.setAttribute('role', 'rowgroup')
      gridHeadRow = el('tr')
      gridHeadRow.setAttribute('role', 'row')
      thead.append(gridHeadRow)
      gridBody = el('tbody')
      gridBody.setAttribute('role', 'rowgroup')
      table.append(colgroup, thead, gridBody)
      gridBody.addEventListener('keydown', onGridKey)
      gridBody.addEventListener('click', (e) => {
        const cell = e.target && e.target.closest ? e.target.closest('[data-key]') : null
        if (cell) choose(cell.getAttribute('data-key'))
      })
      gridBody.addEventListener('focusin', (e) => {
        const cell = e.target && e.target.closest ? e.target.closest('[data-key]') : null
        const date = cell ? parseKey(cell.getAttribute('data-key')) : null
        // Only move the roving tab stop here. Switching month on mousedown would
        // replace the cell before its click lands.
        if (!date || keyOf(date) === keyOf(focusDate)) return
        const prev = cellFor(keyOf(focusDate))
        if (prev) {
          prev.tabIndex = -1
          prev.setAttribute('aria-selected', 'false')
        }
        focusDate = date
        cell.tabIndex = 0
        cell.setAttribute('aria-selected', 'true')
      })

      const foot = el('div', 'bnc-foot')
      const seg = el('div', 'bnc-seg')
      seg.setAttribute('role', 'group')
      seg.setAttribute('aria-label', 'First day of the week')
      segMon = button('', weekdayShort(1), 'Weeks start on ' + weekdayLong(1), () => setWeekStart(1))
      segSun = button('', weekdayShort(0), 'Weeks start on ' + weekdayLong(0), () => setWeekStart(0))
      seg.append(el('span', 'bnc-seg-label', 'Week starts'), segMon, segSun)
      weeksBtn = button('', 'Week numbers', 'Show ISO week numbers', toggleWeeks)
      foot.append(seg, weeksBtn)

      panel.append(el('div', 'bnc-grabber'), head, table, foot)
      root.append(backdrop, panel)
    }

    const onResize = () => position()

    const open = () => {
      if (root) {
        focusCell()
        return
      }
      noteDays = null
      const active = parseKey(activeKey())
      const now = new Date()
      focusDate = active || makeDate(now.getFullYear(), now.getMonth(), now.getDate())
      view = makeDate(focusDate.getFullYear(), focusDate.getMonth(), 1)
      returnFocus = document.activeElement && document.activeElement !== document.body ? document.activeElement : null
      build()
      renderHead()
      renderGrid()
      document.body.append(root)
      position()
      trigger.setAttribute('aria-expanded', 'true')
      outsideEvent = typeof window.PointerEvent === 'function' ? 'pointerdown' : 'mousedown'
      document.addEventListener(outsideEvent, onOutside, true)
      window.addEventListener('resize', onResize)
      // Deferred so a closing palette cannot take focus back from the grid.
      ctx.setTimeout(() => {
        position()
        focusCell()
      }, 0)
    }

    function close(restore) {
      if (!root) return
      document.removeEventListener(outsideEvent, onOutside, true)
      window.removeEventListener('resize', onResize)
      root.remove()
      root = panel = titleEl = gridBody = gridHeadRow = colgroup = segMon = segSun = weeksBtn = null
      trigger.setAttribute('aria-expanded', 'false')
      const back = returnFocus
      returnFocus = null
      if (restore && back && back.isConnected && typeof back.focus === 'function') {
        try {
          back.focus()
        } catch (e) {
          // ignore
        }
      }
    }

    function choose(key) {
      if (!parseKey(key)) return
      close(false)
      openDay(key)
    }

    ctx.onDispose(() => close(false))

    // ---- Live updates ------------------------------------------------------

    let marksTimer = null
    const scheduleMarks = () => {
      noteDays = null
      if (!root || marksTimer) return
      marksTimer = ctx.setTimeout(() => {
        marksTimer = null
        refreshMarks()
      }, 120)
    }
    // listNotes() is in memory, so recounting the dots is cheap; it only runs while open.
    ctx.onVaultChange(scheduleMarks)

    ctx.onNoteOpen(() => {
      if (root) refreshMarks()
    })

    ctx.setInterval(() => {
      if (keyOf(new Date()) === todayKey) return
      renderTrigger()
      if (root) refreshMarks()
    }, 30000)

    // ---- Commands ----------------------------------------------------------

    ctx.registerShortcut('alt+shift+c', () => {
      if (root) close(true)
      else open()
    })
    ctx.registerShortcut('alt+shift+h', () => stepDay(-1))
    ctx.registerShortcut('alt+shift+l', () => stepDay(1))

    ctx.registerActions(() => {
      const items = [{
        icon: 'contents',
        title: 'Open calendar',
        keywords: 'calendar month daily notes date journal',
        meta: shortcutLabel('C'),
        run: open,
      }]
      const date = parseKey(activeKey())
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
