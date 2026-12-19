// Writing Goal: a daily word goal in the statusbar.
// Counts net words added today across notes on this device. Each note gets a
// baseline when it opens, so opening a long note adds nothing and deleting
// text you wrote takes it back off.

const ID = 'community.writing-goal'
const KEEP_DAYS = 120
const STORE_KEY = 'data'
const DEFAULT_GOAL = 500
const MIN_GOAL = 10
const MAX_GOAL = 100000
const PRESETS = [250, 500, 1000, 1667]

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

const fmt = (n) => {
  try { return Number(n).toLocaleString() } catch (e) { return String(n) }
}
const dateLabel = (d, opts) => {
  try { return d.toLocaleDateString(undefined, opts) } catch (e) { return keyOf(d) }
}
const clampGoal = (n) => Math.max(MIN_GOAL, Math.min(MAX_GOAL, Math.round(n)))

function el(tag, cls, text) {
  const node = document.createElement(tag)
  if (cls) node.className = cls
  if (text != null) node.textContent = text
  return node
}

const CSS = `
.bnwg-pill { appearance: none; -webkit-appearance: none; display: inline-flex; align-items: center; gap: 6px; margin: 0 8px 0 0; padding: 0 4px; border: 0; border-radius: var(--blinknote-radius-xs); background: transparent; color: var(--blinknote-text-muted); font-family: var(--blinknote-font-ui); font-size: var(--blinknote-text-sm); font-weight: 400; font-variant-numeric: tabular-nums; line-height: 20px; cursor: pointer; white-space: nowrap; -webkit-tap-highlight-color: transparent; }
.bnwg-pill:hover, .bnwg-pill:focus-visible, .bnwg-pill[aria-expanded='true'] { color: var(--blinknote-text); background: var(--blinknote-item-hover); outline: none; }
.bnwg-pill.bnwg-met { color: var(--blinknote-success); }
.bnwg-ring { position: relative; display: inline-block; width: 12px; height: 12px; border-radius: 50%; background: var(--blinknote-border-strong); flex-shrink: 0; }
.bnwg-ring::after { content: ''; position: absolute; top: 2px; right: 2px; bottom: 2px; left: 2px; border-radius: 50%; background: var(--blinknote-bg); }
.bnwg-bar { position: relative; display: inline-block; width: 22px; height: 4px; border-radius: 2px; background: var(--blinknote-border-strong); overflow: hidden; flex-shrink: 0; }
.bnwg-bar i { position: absolute; top: 0; bottom: 0; left: 0; border-radius: 2px; background: var(--blinknote-accent); }
.bnwg-met .bnwg-bar i { background: var(--blinknote-success); }
.bnwg-overlay { position: fixed; top: 0; right: 0; bottom: 0; left: 0; z-index: 49; }
.bnwg-overlay.bnwg-modal { display: flex; align-items: center; justify-content: center; padding: 16px; background: var(--blinknote-backdrop); }
.bnwg-panel { box-sizing: border-box; position: absolute; width: 300px; max-width: calc(100vw - 16px); max-height: 86vh; overflow-y: auto; padding: 16px; border-radius: var(--blinknote-radius-lg); border: 1px solid var(--blinknote-border); background: var(--blinknote-surface-elevated); color: var(--blinknote-text); box-shadow: var(--blinknote-shadow-md); font-family: var(--blinknote-font-ui); font-size: var(--blinknote-text-sm); line-height: 1.4; outline: none; }
.bnwg-modal .bnwg-panel { position: relative; width: 340px; }
.bnwg-today { display: flex; align-items: baseline; gap: 6px; margin: 0 0 2px; }
.bnwg-big { font-size: var(--blinknote-text-xl); font-weight: 600; color: var(--blinknote-text); font-variant-numeric: tabular-nums; }
.bnwg-of { color: var(--blinknote-text-muted); font-size: var(--blinknote-text-base); }
.bnwg-track { height: 6px; margin: 8px 0 6px; border-radius: 3px; background: var(--blinknote-border); overflow: hidden; }
.bnwg-fill { height: 100%; border-radius: 3px; background: var(--blinknote-accent); }
.bnwg-done .bnwg-fill { background: var(--blinknote-success); }
.bnwg-sub { display: flex; justify-content: space-between; gap: 8px; color: var(--blinknote-text-muted); font-variant-numeric: tabular-nums; }
.bnwg-sub b { font-weight: 600; color: var(--blinknote-text-secondary); }
.bnwg-sec { margin: 16px 0 8px; font-size: var(--blinknote-text-xs); font-weight: 600; color: var(--blinknote-text-muted); text-transform: uppercase; letter-spacing: 0.04em; }
.bnwg-step { display: flex; align-items: center; gap: 6px; }
.bnwg-step button, .bnwg-chip { appearance: none; -webkit-appearance: none; margin: 0; font-family: inherit; cursor: pointer; -webkit-tap-highlight-color: transparent; }
.bnwg-step button { width: 32px; height: 32px; flex-shrink: 0; border: 1px solid var(--blinknote-border); border-radius: var(--blinknote-radius-sm); background: var(--blinknote-surface-elevated); color: var(--blinknote-text-secondary); font-size: var(--blinknote-text-lg); font-weight: 400; line-height: 1; }
.bnwg-step button:hover { background: var(--blinknote-item-hover); color: var(--blinknote-text); }
.bnwg-input { box-sizing: border-box; flex: 1; min-width: 0; height: 32px; padding: 0 10px; border: 1px solid var(--blinknote-border); border-radius: var(--blinknote-radius-sm); background: var(--blinknote-bg); color: var(--blinknote-text); font-family: inherit; font-size: var(--blinknote-text-base); font-variant-numeric: tabular-nums; text-align: center; -moz-appearance: textfield; }
.bnwg-input::-webkit-outer-spin-button, .bnwg-input::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
.bnwg-input:focus { outline: none; border-color: var(--blinknote-accent); box-shadow: 0 0 0 3px var(--blinknote-accent-soft); }
.bnwg-unit { color: var(--blinknote-text-muted); }
.bnwg-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.bnwg-chip { padding: 3px 10px; border: 1px solid var(--blinknote-border); border-radius: var(--blinknote-radius-pill); background: transparent; color: var(--blinknote-text-secondary); font-size: var(--blinknote-text-sm); font-weight: 400; font-variant-numeric: tabular-nums; }
.bnwg-chip:hover { background: var(--blinknote-item-hover); }
.bnwg-chip[aria-pressed='true'] { border-color: var(--blinknote-accent); background: var(--blinknote-accent-soft); color: var(--blinknote-text); }
.bnwg-week { display: flex; align-items: flex-end; gap: 6px; }
.bnwg-day { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: center; gap: 4px; }
.bnwg-col { position: relative; width: 100%; max-width: 28px; height: 64px; border-radius: var(--blinknote-radius-xs); background: var(--blinknote-surface-subtle); overflow: hidden; }
.bnwg-col i { position: absolute; left: 0; right: 0; bottom: 0; border-radius: var(--blinknote-radius-xs); background: var(--blinknote-accent); opacity: 0.55; }
.bnwg-col.bnwg-hit i { background: var(--blinknote-success); opacity: 0.9; }
.bnwg-col.bnwg-now { box-shadow: inset 0 0 0 1px var(--blinknote-border-strong); }
.bnwg-goal { position: absolute; left: 0; right: 0; height: 0; border-top: 1px dashed var(--blinknote-text-faint); }
.bnwg-num { font-size: var(--blinknote-text-xs); color: var(--blinknote-text-secondary); font-variant-numeric: tabular-nums; white-space: nowrap; }
.bnwg-wd { font-size: var(--blinknote-text-xs); color: var(--blinknote-text-muted); white-space: nowrap; }
.bnwg-now-label { color: var(--blinknote-text); font-weight: 600; }
.bnwg-note { margin: 14px 0 0; font-size: var(--blinknote-text-xs); color: var(--blinknote-text-faint); }
@media (any-pointer: coarse) {
  .bnwg-pill { min-height: 44px; padding: 0 10px; margin-right: 0; }
  .bnwg-step button, .bnwg-input { height: 44px; }
  .bnwg-step button { width: 44px; }
  .bnwg-chip { min-height: 36px; padding: 0 14px; }
}
@media (max-width: 560px) {
  .bnwg-overlay { background: var(--blinknote-backdrop); }
  .bnwg-overlay.bnwg-modal { align-items: flex-end; padding: 0; }
  .bnwg-panel, .bnwg-modal .bnwg-panel { position: fixed; left: 0; right: 0; bottom: 0; top: auto; width: auto; max-width: none; border-radius: var(--blinknote-radius-xl) var(--blinknote-radius-xl) 0 0; border-bottom: 0; padding: 18px 18px 22px; padding-bottom: calc(22px + env(safe-area-inset-bottom, 0px)); box-shadow: var(--blinknote-shadow-lg); }
}
`

export default {
  kind: 'plugin',
  id: ID,
  name: 'Writing Goal',
  description: 'A daily word goal in the statusbar with a progress ring, streaks, and your last 7 days.',
  version: '1.0.0',
  apiVersion: 1,

  activate(ctx) {
    // ---------- storage ----------
    // { v, goal, d: { 'YYYY-MM-DD': [netWords, goal] }, st: { n, last, best }, toast: dayKey }
    const load = () => {
      let data = null
      try { data = JSON.parse(ctx.storage.get(STORE_KEY) || 'null') } catch (e) { data = null }
      if (!data || typeof data !== 'object' || data.v !== 1) data = { v: 1, goal: DEFAULT_GOAL, d: {}, st: null, toast: '' }
      if (!data.d || typeof data.d !== 'object') data.d = {}
      if (!(data.goal >= MIN_GOAL)) data.goal = DEFAULT_GOAL
      if (!data.st || typeof data.st !== 'object') data.st = { n: 0, last: '', best: 0 }
      return data
    }
    const save = (data) => {
      const cutoff = keyOf(addDays(startOfToday(), -KEEP_DAYS))
      const keys = Object.keys(data.d)
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i]
        if (!KEY_RE.test(k) || k < cutoff || !Array.isArray(data.d[k])) delete data.d[k]
      }
      ctx.storage.set(STORE_KEY, JSON.stringify(data))
    }
    const markMet = (data, k) => {
      const st = data.st
      if (st.last && st.last >= k) return
      st.n = st.last && dayNum(k) - dayNum(st.last) === 1 ? (st.n | 0) + 1 : 1
      st.last = k
      st.best = Math.max(st.best | 0, st.n)
    }
    const currentStreak = (data) => {
      const st = data.st
      if (!st || !st.last) return 0
      const gap = dayNum(todayKey()) - dayNum(st.last)
      return gap === 0 || gap === 1 ? st.n | 0 : 0
    }

    // ---------- tracking ----------
    const last = new Map() // noteId -> word count at last look
    let pend = { k: todayKey(), w: 0 }
    let flushTimer = null
    let cache = load()

    // Read, merge and write in one step, so two open windows add up rather than overwrite.
    const flush = () => {
      if (flushTimer) { flushTimer(); flushTimer = null }
      const data = load()
      const k = pend.k
      if (pend.w !== 0 || k === todayKey()) {
        const row = data.d[k] || (data.d[k] = [0, data.goal])
        row[0] = (row[0] | 0) + pend.w
        if (k === todayKey()) row[1] = data.goal
        if (row[0] >= row[1]) {
          markMet(data, k)
          if (k === todayKey() && data.toast !== k) {
            data.toast = k
            const s = currentStreak(data)
            ctx.toast('Daily goal reached: ' + fmt(row[0]) + ' words' + (s > 1 ? '. ' + s + '-day streak.' : '.'))
          }
        }
      }
      pend = { k: todayKey(), w: 0 }
      save(data)
      cache = data
      render()
    }
    const scheduleFlush = () => {
      if (flushTimer) return
      flushTimer = ctx.setTimeout(() => {
        flushTimer = null
        flush()
      }, 3000)
    }

    const todayWords = () => {
      const k = todayKey()
      const row = cache.d[k]
      return Math.max(0, (row ? row[0] | 0 : 0) + (pend.k === k ? pend.w : 0))
    }

    ctx.onNoteOpen((noteId) => {
      if (noteId) last.set(noteId, countWords(ctx.editor.getText()))
    })
    ctx.onNoteChange((noteId) => {
      if (!noteId) return
      const now = countWords(ctx.editor.getText())
      const prev = last.get(noteId)
      last.set(noteId, now)
      if (prev === undefined || prev === now) return
      if (pend.k !== todayKey()) flush()
      pend.w += now - prev
      render()
      scheduleFlush()
    })
    ctx.onVaultChange((ev) => {
      if (ev && ev.type === 'delete' && ev.noteId) last.delete(ev.noteId)
    })
    const activeId = ctx.vault.getActiveNoteId()
    if (activeId) last.set(activeId, countWords(ctx.editor.getText()))

    // ---------- statusbar ----------
    const ringOk = (() => {
      try { return !!(window.CSS && CSS.supports && CSS.supports('background', 'conic-gradient(red 10%, blue 0)')) } catch (e) { return false }
    })()
    const pill = el('button', 'bnwg-pill')
    pill.type = 'button'
    pill.setAttribute('aria-haspopup', 'dialog')
    pill.setAttribute('aria-expanded', 'false')
    const meter = el('span', ringOk ? 'bnwg-ring' : 'bnwg-bar')
    meter.setAttribute('aria-hidden', 'true')
    const barFill = ringOk ? null : el('i')
    if (barFill) meter.appendChild(barFill)
    const label = el('span')
    pill.appendChild(meter)
    pill.appendChild(label)

    let panelRefresh = null
    function render() {
      const goal = cache.goal
      const words = todayWords()
      const frac = Math.min(1, words / goal)
      const met = words >= goal
      const pct = Math.round(frac * 100)
      label.textContent = fmt(words) + ' / ' + fmt(goal)
      pill.classList.toggle('bnwg-met', met)
      const colour = met ? 'var(--blinknote-success)' : 'var(--blinknote-accent)'
      if (ringOk) meter.style.background = 'conic-gradient(' + colour + ' ' + pct + '%, var(--blinknote-border-strong) 0)'
      else if (barFill) barFill.style.width = pct + '%'
      const s = currentStreak(cache)
      pill.title = 'Daily goal: ' + fmt(words) + ' of ' + fmt(goal) + ' words' + (s ? ' \u00b7 ' + s + '-day streak' : '')
      pill.setAttribute('aria-label', pill.title)
      if (panelRefresh) panelRefresh()
    }

    ctx.addStyle(CSS)
    ctx.registerStatusItem(pill)

    // ---------- panel ----------
    let closePanel = null

    const setGoal = (n) => {
      const goal = clampGoal(n)
      flush()
      const data = load()
      data.goal = goal
      const k = todayKey()
      const row = data.d[k] || (data.d[k] = [0, goal])
      row[1] = goal
      if (row[0] >= goal) {
        markMet(data, k)
        data.toast = k // the user can see it; no toast for lowering the bar
      }
      save(data)
      cache = data
      render()
    }

    const buildWeek = (wrap) => {
      wrap.textContent = ''
      const today = startOfToday()
      const tk = keyOf(today)
      const rows = []
      let top = cache.goal
      for (let i = 6; i >= 0; i--) {
        const d = addDays(today, -i)
        const k = keyOf(d)
        const row = cache.d[k]
        const words = k === tk ? todayWords() : Math.max(0, row ? row[0] | 0 : 0)
        const goal = k === tk ? cache.goal : (row && row[1] > 0 ? row[1] : cache.goal)
        rows.push({ d: d, k: k, words: words, goal: goal })
        if (words > top) top = words
        if (goal > top) top = goal
      }
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i]
        const day = el('div', 'bnwg-day')
        const col = el('div', 'bnwg-col')
        const fill = el('i')
        fill.style.height = (r.words > 0 ? Math.max(4, Math.round((r.words / top) * 100)) : 0) + '%'
        col.appendChild(fill)
        const line = el('span', 'bnwg-goal')
        line.style.bottom = Math.round((r.goal / top) * 100) + '%'
        col.appendChild(line)
        if (r.words >= r.goal) col.classList.add('bnwg-hit')
        if (r.k === tk) col.classList.add('bnwg-now')
        const wd = el('span', 'bnwg-wd' + (r.k === tk ? ' bnwg-now-label' : ''), r.k === tk ? 'Today' : dateLabel(r.d, { weekday: 'short' }))
        day.appendChild(el('span', 'bnwg-num', r.words >= 1000 ? (Math.round(r.words / 100) / 10) + 'k' : String(r.words)))
        day.appendChild(col)
        day.appendChild(wd)
        day.setAttribute('aria-label', dateLabel(r.d, { weekday: 'long', month: 'short', day: 'numeric' }) + ': ' + fmt(r.words) + ' of ' + fmt(r.goal) + ' words')
        day.setAttribute('role', 'listitem')
        wrap.appendChild(day)
      }
    }

    const openPanel = (mode) => {
      if (closePanel) closePanel()
      flush()
      const anchored = mode === 'anchor' && pill.isConnected
      const prevFocus = document.activeElement
      const overlay = el('div', 'bnwg-overlay' + (anchored ? '' : ' bnwg-modal'))
      const panel = el('div', 'bnwg-panel')
      panel.setAttribute('role', 'dialog')
      panel.setAttribute('aria-label', 'Daily writing goal')
      panel.tabIndex = -1

      const todayRow = el('div', 'bnwg-today')
      const big = el('span', 'bnwg-big')
      const of = el('span', 'bnwg-of')
      todayRow.appendChild(big)
      todayRow.appendChild(of)
      const track = el('div', 'bnwg-track')
      const fill = el('div', 'bnwg-fill')
      track.appendChild(fill)
      track.setAttribute('role', 'progressbar')
      track.setAttribute('aria-valuemin', '0')
      const sub = el('div', 'bnwg-sub')
      const left = el('span')
      const right = el('span')
      sub.appendChild(left)
      sub.appendChild(right)

      const goalHead = el('div', 'bnwg-sec', 'Daily goal')
      const step = el('div', 'bnwg-step')
      const minus = el('button', '', '\u2212')
      minus.type = 'button'
      minus.setAttribute('aria-label', 'Decrease goal')
      const input = el('input', 'bnwg-input')
      input.type = 'number'
      input.min = String(MIN_GOAL)
      input.max = String(MAX_GOAL)
      input.step = '50'
      input.inputMode = 'numeric'
      input.setAttribute('aria-label', 'Daily goal in words')
      const plus = el('button', '', '+')
      plus.type = 'button'
      plus.setAttribute('aria-label', 'Increase goal')
      step.appendChild(minus)
      step.appendChild(input)
      step.appendChild(plus)
      step.appendChild(el('span', 'bnwg-unit', 'words'))
      const chips = el('div', 'bnwg-chips')
      const chipEls = PRESETS.map((n) => {
        const c = el('button', 'bnwg-chip', fmt(n))
        c.type = 'button'
        c.addEventListener('click', () => setGoal(n))
        chips.appendChild(c)
        return c
      })

      const weekHead = el('div', 'bnwg-sec', 'Last 7 days')
      const week = el('div', 'bnwg-week')
      week.setAttribute('role', 'list')

      panel.appendChild(todayRow)
      panel.appendChild(track)
      panel.appendChild(sub)
      if (mode === 'week') {
        panel.appendChild(weekHead)
        panel.appendChild(week)
        panel.appendChild(goalHead)
        panel.appendChild(step)
        panel.appendChild(chips)
      } else {
        panel.appendChild(goalHead)
        panel.appendChild(step)
        panel.appendChild(chips)
        panel.appendChild(weekHead)
        panel.appendChild(week)
      }
      panel.appendChild(el('p', 'bnwg-note', 'Net words added today on this device. Opening a note adds nothing; deleting text takes words back.'))
      overlay.appendChild(panel)

      const refresh = () => {
        const words = todayWords()
        const goal = cache.goal
        big.textContent = fmt(words)
        of.textContent = 'of ' + fmt(goal) + ' words today'
        const pct = Math.min(100, Math.round((words / goal) * 100))
        fill.style.width = pct + '%'
        track.setAttribute('aria-valuemax', String(goal))
        track.setAttribute('aria-valuenow', String(Math.min(words, goal)))
        panel.classList.toggle('bnwg-done', words >= goal)
        left.textContent = words >= goal ? 'Goal reached' : fmt(goal - words) + ' to go'
        const s = currentStreak(cache)
        right.textContent = ''
        right.appendChild(el('b', '', s + (s === 1 ? ' day' : ' days')))
        right.appendChild(document.createTextNode(' streak \u00b7 best ' + Math.max(s, cache.st.best | 0)))
        if (document.activeElement !== input) input.value = String(goal)
        chipEls.forEach((c, i) => c.setAttribute('aria-pressed', String(PRESETS[i] === goal)))
        buildWeek(week)
      }

      const commitInput = () => {
        const n = parseInt(input.value, 10)
        if (n >= MIN_GOAL && n !== cache.goal) setGoal(n)
        else if (!(n >= MIN_GOAL)) input.value = String(cache.goal)
      }
      let inputTimer = null
      input.addEventListener('input', () => {
        if (inputTimer) inputTimer()
        inputTimer = ctx.setTimeout(() => {
          inputTimer = null
          const n = parseInt(input.value, 10)
          if (n >= MIN_GOAL && n !== cache.goal) setGoal(n)
        }, 700)
      })
      input.addEventListener('change', commitInput)
      input.addEventListener('blur', commitInput)
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          commitInput()
          if (closePanel) closePanel()
        }
      })
      const nudge = (dir) => {
        const g = cache.goal
        const stepBy = g >= 2000 ? 250 : g >= 500 ? 100 : 50
        const next = dir > 0 ? Math.floor(g / stepBy) * stepBy + stepBy : Math.ceil(g / stepBy) * stepBy - stepBy
        setGoal(next)
      }
      minus.addEventListener('click', () => nudge(-1))
      plus.addEventListener('click', () => nudge(1))

      const place = () => {
        if (!anchored) return
        if (window.innerWidth <= 560) {
          panel.style.left = panel.style.right = panel.style.bottom = panel.style.top = ''
          return
        }
        const r = pill.getBoundingClientRect()
        const w = Math.min(300, window.innerWidth - 16)
        let leftPx = Math.round(r.right - w)
        if (leftPx + w > window.innerWidth - 8) leftPx = window.innerWidth - 8 - w
        if (leftPx < 8) leftPx = 8
        panel.style.left = leftPx + 'px'
        if (r.top > window.innerHeight / 2) {
          panel.style.top = ''
          panel.style.bottom = Math.max(8, Math.round(window.innerHeight - r.top + 6)) + 'px'
        } else {
          panel.style.bottom = ''
          panel.style.top = Math.round(r.bottom + 6) + 'px'
        }
      }

      const onKey = (e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          if (closePanel) closePanel()
        }
      }
      closePanel = () => {
        closePanel = null
        panelRefresh = null
        if (inputTimer) { inputTimer(); inputTimer = null }
        window.removeEventListener('keydown', onKey, true)
        window.removeEventListener('resize', place)
        pill.setAttribute('aria-expanded', 'false')
        overlay.remove()
        if (prevFocus && prevFocus !== document.body && prevFocus.focus && document.contains(prevFocus)) {
          try { prevFocus.focus() } catch (e) { /* ignore */ }
        }
      }
      overlay.addEventListener('mousedown', (e) => {
        if (e.target === overlay) {
          e.preventDefault()
          commitInput()
          if (closePanel) closePanel()
        }
      })
      window.addEventListener('keydown', onKey, true)
      window.addEventListener('resize', place)

      panelRefresh = refresh
      refresh()
      document.body.appendChild(overlay)
      place()
      pill.setAttribute('aria-expanded', anchored ? 'true' : 'false')
      if (mode === 'goal') {
        try { input.focus(); input.select() } catch (e) { /* ignore */ }
      } else {
        try { panel.focus() } catch (e) { /* ignore */ }
      }
    }

    pill.addEventListener('click', () => {
      if (closePanel) closePanel()
      else openPanel('anchor')
    })

    ctx.registerActions(() => {
      const words = todayWords()
      return [
        {
          icon: 'check',
          title: 'Writing goal: last 7 days',
          keywords: 'writing goal words daily stats streak week progress',
          meta: fmt(words) + ' / ' + fmt(cache.goal),
          run: () => openPanel('week'),
        },
        {
          icon: 'compose',
          title: 'Set daily writing goal',
          keywords: 'writing goal words target daily',
          meta: fmt(cache.goal) + ' words',
          run: () => openPanel('goal'),
        },
      ]
    })

    // ---------- lifecycle ----------
    const onHide = () => {
      if (document.visibilityState === 'hidden') flush()
      else {
        cache = load()
        render()
      }
    }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', flush)

    // Midnight rollover while the app stays open, and pick up other windows' progress.
    let shownDay = todayKey()
    ctx.setInterval(() => {
      const k = todayKey()
      if (k !== shownDay) {
        shownDay = k
        flush()
      } else if (!flushTimer && pend.w === 0) {
        cache = load()
        render()
      }
    }, 30000)

    ctx.onDispose(() => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', flush)
      if (closePanel) closePanel()
      try { flush() } catch (e) { /* ignore */ }
    })

    render()
  },
}
