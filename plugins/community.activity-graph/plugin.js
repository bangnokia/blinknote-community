// Activity Graph: a calm, GitHub-style heatmap of your writing.
// Records words written and notes touched per local day on this device,
// seeds history from note modification times, and renders it as a DOM grid.

const ID = 'community.activity-graph'
const KEEP_DAYS = 400
const MAX_IDS = 300
const STORE_KEY = 'data'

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
const plural = (n, one, many) => fmt(n) + ' ' + (n === 1 ? one : many)
const dateLabel = (d, opts) => {
  try { return d.toLocaleDateString(undefined, opts) } catch (e) { return keyOf(d) }
}

function el(tag, cls, text) {
  const node = document.createElement(tag)
  if (cls) node.className = cls
  if (text != null) node.textContent = text
  return node
}

function parseOptions(source) {
  const opts = { weeks: 53, metric: 'words', start: 0 }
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

const CSS = `
.bnag { font-family: var(--blinknote-font-ui); color: var(--blinknote-text-secondary); font-size: var(--blinknote-text-sm); line-height: 1.4; --bnag-cell: 10px; --bnag-gap: 2px; margin: 4px 0; }
.bnag-stats { display: flex; flex-wrap: wrap; gap: 4px 16px; margin: 0 0 10px; }
.bnag-stat { white-space: nowrap; }
.bnag-stat b { font-weight: 600; color: var(--blinknote-text); font-variant-numeric: tabular-nums; }
.bnag-scroll { overflow-x: auto; overflow-y: hidden; -webkit-overflow-scrolling: touch; padding: 2px 2px 6px; border-radius: var(--blinknote-radius-sm); outline: none; }
.bnag-scroll:focus-visible { box-shadow: 0 0 0 2px var(--blinknote-accent-soft); }
.bnag-grid { display: inline-grid; gap: var(--bnag-gap); grid-auto-flow: row; vertical-align: top; }
.bnag-month, .bnag-wd { font-size: var(--blinknote-text-xs); color: var(--blinknote-text-muted); white-space: nowrap; user-select: none; -webkit-user-select: none; }
.bnag-month { line-height: 14px; overflow: visible; }
.bnag-wd { line-height: var(--bnag-cell); padding-right: 4px; text-align: right; }
.bnag-cell { position: relative; display: block; width: var(--bnag-cell); height: var(--bnag-cell); border-radius: 2px; background: var(--blinknote-border); cursor: pointer; -webkit-tap-highlight-color: transparent; }
.bnag-cell::before { content: ''; position: absolute; top: 0; right: 0; bottom: 0; left: 0; border-radius: inherit; background: var(--blinknote-accent); opacity: 0; }
.bnag-cell[data-l='1']::before { opacity: 0.28; }
.bnag-cell[data-l='2']::before { opacity: 0.5; }
.bnag-cell[data-l='3']::before { opacity: 0.74; }
.bnag-cell[data-l='4']::before { opacity: 1; }
.bnag-cell.bnag-today { box-shadow: inset 0 0 0 1px var(--blinknote-border-strong); }
.bnag-cell.bnag-sel { outline: 2px solid var(--blinknote-text); outline-offset: 1px; z-index: 1; }
.bnag-foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 16px; margin-top: 6px; }
.bnag-detail { color: var(--blinknote-text-secondary); min-height: 17px; font-variant-numeric: tabular-nums; }
.bnag-detail b { font-weight: 600; color: var(--blinknote-text); }
.bnag-legend { display: inline-flex; align-items: center; gap: 3px; font-size: var(--blinknote-text-xs); color: var(--blinknote-text-muted); }
.bnag-legend .bnag-cell { cursor: default; }
.bnag-legend span:first-child { margin-right: 3px; }
.bnag-legend span:last-child { margin-left: 3px; }
.bnag-overlay { position: fixed; top: 0; right: 0; bottom: 0; left: 0; z-index: 49; display: flex; align-items: center; justify-content: center; padding: 16px; background: var(--blinknote-backdrop); }
.bnag-panel { box-sizing: border-box; width: 100%; max-width: 760px; max-height: 88vh; overflow-y: auto; padding: 20px 22px 18px; border-radius: var(--blinknote-radius-xl); border: 1px solid var(--blinknote-border); background: var(--blinknote-surface-elevated); color: var(--blinknote-text); box-shadow: var(--blinknote-shadow-lg); font-family: var(--blinknote-font-ui); outline: none; }
.bnag-head { display: flex; align-items: center; gap: 10px; margin-bottom: 14px; }
.bnag-title { flex: 1; margin: 0; font-size: var(--blinknote-text-md); font-weight: 600; color: var(--blinknote-text); }
.bnag-seg { display: inline-flex; padding: 2px; border-radius: var(--blinknote-radius-sm); background: var(--blinknote-surface-subtle); }
.bnag-seg button, .bnag-close { appearance: none; -webkit-appearance: none; border: 0; margin: 0; font-family: inherit; cursor: pointer; }
.bnag-seg button { padding: 4px 10px; border-radius: var(--blinknote-radius-xs); background: transparent; color: var(--blinknote-text-muted); font-size: var(--blinknote-text-sm); font-weight: 500; }
.bnag-seg button[aria-pressed='true'] { background: var(--blinknote-surface-elevated); color: var(--blinknote-text); box-shadow: var(--blinknote-shadow-xs); }
.bnag-close { display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; border-radius: var(--blinknote-radius-sm); background: transparent; color: var(--blinknote-text-muted); }
.bnag-close:hover, .bnag-close:focus-visible { background: var(--blinknote-item-hover); color: var(--blinknote-text); outline: none; }
.bnag-x { position: relative; display: block; width: 14px; height: 14px; }
.bnag-x::before, .bnag-x::after { content: ''; position: absolute; left: 0; top: 6px; width: 14px; height: 2px; border-radius: 1px; background: currentColor; transform: rotate(45deg); }
.bnag-x::after { transform: rotate(-45deg); }
.bnag-note { margin: 12px 0 0; font-size: var(--blinknote-text-xs); color: var(--blinknote-text-faint); }
@media (any-pointer: coarse) {
  .bnag { --bnag-cell: 15px; --bnag-gap: 3px; }
  .bnag-legend .bnag-cell { width: 11px; height: 11px; }
  .bnag-seg button { min-height: 36px; padding: 0 14px; }
  .bnag-close { width: 44px; height: 44px; }
}
@media (max-width: 560px) {
  .bnag-overlay { align-items: flex-end; padding: 0; }
  .bnag-panel { max-width: none; border-radius: var(--blinknote-radius-xl) var(--blinknote-radius-xl) 0 0; border-bottom: 0; padding: 16px 16px 20px; padding-bottom: calc(20px + env(safe-area-inset-bottom, 0px)); max-height: 92vh; }
}
@media (prefers-reduced-motion: no-preference) {
  .bnag-cell::before { transition: opacity var(--blinknote-dur-base) ease; }
}
`

export default {
  kind: 'plugin',
  id: ID,
  name: 'Activity Graph',
  description: 'A GitHub-style heatmap of words written and notes touched each day, with streaks.',
  version: '1.0.0',
  apiVersion: 1,

  activate(ctx) {
    // ---------- storage ----------
    // { v, d: { 'YYYY-MM-DD': [words, notes] }, t/p: { k, ids } touched sets for dedupe, s: last catch-up ms }
    const load = () => {
      let data = null
      try { data = JSON.parse(ctx.storage.get(STORE_KEY) || 'null') } catch (e) { data = null }
      if (!data || typeof data !== 'object' || data.v !== 1) data = { v: 1, d: {}, t: null, p: null, s: 0 }
      if (!data.d || typeof data.d !== 'object') data.d = {}
      return data
    }
    const prune = (data) => {
      const cutoff = keyOf(addDays(startOfToday(), -KEEP_DAYS))
      const keys = Object.keys(data.d)
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i]
        const v = data.d[k]
        if (!KEY_RE.test(k) || k < cutoff || !Array.isArray(v) || (!(v[0] > 0) && !(v[1] > 0))) delete data.d[k]
      }
    }
    const save = (data) => {
      prune(data)
      ctx.storage.set(STORE_KEY, JSON.stringify(data))
    }
    const bump = (data, k, words, notes) => {
      const row = data.d[k] || (data.d[k] = [0, 0])
      row[0] = Math.max(0, (row[0] | 0) + words)
      row[1] = Math.max(0, (row[1] | 0) + notes)
    }
    // Touched-note sets for today and the previous active day, so a note counts once per day.
    const setFor = (data, k, roll) => {
      if (data.t && data.t.k === k) return data.t
      if (data.p && data.p.k === k) return data.p
      if (roll && (!data.t || data.t.k < k)) {
        data.p = data.t
        data.t = { k: k, ids: [] }
        return data.t
      }
      return null
    }
    const touch = (data, k, id) => {
      const set = setFor(data, k, true)
      if (set) {
        if (set.ids.indexOf(id) >= 0) return
        if (set.ids.length < MAX_IDS) set.ids.push(id)
      }
      bump(data, k, 0, 1)
    }

    // ---------- catch-up from note modification times ----------
    const catchUp = (data) => {
      const notes = ctx.vault.listNotes()
      if (!notes || !notes.length) return false
      const since = data.s || 0
      const oldest = addDays(startOfToday(), -KEEP_DAYS).getTime()
      const fresh = []
      for (let i = 0; i < notes.length; i++) {
        const n = notes[i]
        if (n && typeof n.updatedAt === 'number' && n.updatedAt > since && n.updatedAt >= oldest) fresh.push(n)
      }
      fresh.sort((a, b) => a.updatedAt - b.updatedAt)
      const now = Date.now()
      for (let i = 0; i < fresh.length; i++) {
        if (fresh[i].updatedAt > now + 60000) continue
        touch(data, keyOf(new Date(fresh[i].updatedAt)), fresh[i].id)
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

    const flush = () => {
      if (flushTimer) { flushTimer(); flushTimer = null }
      const hasPending = pend.w > 0 || pend.ids.length > 0
      if (!hasPending && !needCatchUp) return
      const data = load()
      if (needCatchUp && catchUp(data)) needCatchUp = false
      if (pend.w > 0) bump(data, pend.k, pend.w, 0)
      for (let i = 0; i < pend.ids.length; i++) touch(data, pend.k, pend.ids[i])
      pend = { k: todayKey(), w: 0, ids: [] }
      save(data)
      listeners.forEach((fn) => { try { fn() } catch (e) { /* isolate */ } })
    }
    const scheduleFlush = () => {
      if (flushTimer) return
      flushTimer = ctx.setTimeout(() => {
        flushTimer = null
        flush()
      }, 5000)
    }
    const pending = () => {
      const k = todayKey()
      if (pend.k !== k) flush()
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
    })
    ctx.onVaultChange((ev) => {
      if (!ev || !ev.noteId) return
      if (ev.type === 'delete') {
        last.delete(ev.noteId)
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

    // Redraw graphs when the date rolls over while the app stays open.
    let shownDay = todayKey()
    ctx.setInterval(() => {
      const k = todayKey()
      if (k === shownDay) return
      shownDay = k
      flush()
      listeners.forEach((fn) => { try { fn() } catch (e) { /* isolate */ } })
    }, 60000)

    ctx.addStyle(CSS)

    // ---------- graph ----------
    const streaks = (d, todayK) => {
      const active = (k) => {
        const r = d[k]
        return !!r && (r[0] > 0 || r[1] > 0)
      }
      let cur = 0
      let day = dateOf(todayK)
      if (!active(todayK)) day = addDays(day, -1)
      while (active(keyOf(day))) {
        cur++
        day = addDays(day, -1)
      }
      const keys = Object.keys(d).filter(active).sort()
      let best = 0
      let run = 0
      let prev = null
      for (let i = 0; i < keys.length; i++) {
        const n = dayNum(keys[i])
        run = prev !== null && n === prev + 1 ? run + 1 : 1
        if (run > best) best = run
        prev = n
      }
      return { cur: cur, best: Math.max(best, cur) }
    }

    const levelFn = (values) => {
      const nz = values.filter((v) => v > 0).sort((a, b) => a - b)
      return (v) => {
        if (!(v > 0) || !nz.length) return 0
        let lo = 0
        let hi = nz.length
        while (lo < hi) {
          const mid = (lo + hi) >> 1
          if (nz[mid] <= v) lo = mid + 1
          else hi = mid
        }
        return Math.max(1, Math.min(4, Math.ceil((4 * lo) / nz.length)))
      }
    }

    const swallow = (e) => e.stopPropagation()

    function mountGraph(host, opts, interactive) {
      const root = el('div', 'bnag')
      const stats = el('div', 'bnag-stats')
      const scroller = el('div', 'bnag-scroll')
      const foot = el('div', 'bnag-foot')
      const detail = el('div', 'bnag-detail')
      detail.setAttribute('aria-live', 'polite')
      const legend = el('div', 'bnag-legend')
      legend.setAttribute('aria-hidden', 'true')
      legend.appendChild(el('span', '', 'Less'))
      for (let l = 0; l <= 4; l++) {
        const sw = el('i', 'bnag-cell')
        sw.setAttribute('data-l', String(l))
        legend.appendChild(sw)
      }
      legend.appendChild(el('span', '', 'More'))
      foot.appendChild(detail)
      foot.appendChild(legend)
      root.appendChild(stats)
      root.appendChild(scroller)
      root.appendChild(foot)
      host.appendChild(root)

      scroller.tabIndex = 0
      scroller.setAttribute('role', 'group')
      // Taps on the graph select days instead of opening the fence for editing.
      if (interactive) {
        scroller.addEventListener('mousedown', swallow)
        scroller.addEventListener('pointerdown', swallow)
        scroller.addEventListener('touchstart', swallow, { passive: true })
      }

      let cells = []
      let days = []
      let rows = {}
      let selected = -1
      let todayIdx = -1

      const describe = (i) => {
        detail.textContent = ''
        if (i < 0 || !days[i]) return
        const r = rows[days[i]] || [0, 0]
        const d = dateOf(days[i])
        const sameYear = d.getFullYear() === new Date().getFullYear()
        const label = i === todayIdx ? 'Today' : dateLabel(d, sameYear ? { weekday: 'short', month: 'short', day: 'numeric' } : { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
        detail.appendChild(el('b', '', label))
        if (!r[0] && !r[1]) {
          detail.appendChild(document.createTextNode(' \u00b7 No writing'))
          return
        }
        const bits = []
        if (r[0]) bits.push(plural(r[0], 'word', 'words'))
        if (r[1]) bits.push(plural(r[1], 'note', 'notes') + ' edited')
        detail.appendChild(document.createTextNode(' \u00b7 ' + bits.join(', ')))
      }
      const select = (i) => {
        if (i < 0 || i >= cells.length || !cells[i]) return
        if (selected >= 0 && cells[selected]) {
          cells[selected].classList.remove('bnag-sel')
          cells[selected].setAttribute('aria-selected', 'false')
        }
        selected = i
        cells[i].classList.add('bnag-sel')
        cells[i].setAttribute('aria-selected', 'true')
        describe(i)
      }

      let signature = ''
      const draw = () => {
        const raw = ctx.storage.get(STORE_KEY) || ''
        const sig = todayKey() + '|' + raw
        if (sig === signature) return
        signature = sig
        const data = load()
        const d = data.d
        rows = d
        const today = startOfToday()
        const tk = keyOf(today)
        const keepKey = selected >= 0 ? days[selected] : null
        const weekOffset = (today.getDay() - opts.start + 7) % 7
        const lastWeek = addDays(today, -weekOffset)
        const first = addDays(lastWeek, -(opts.weeks - 1) * 7)
        days = []
        for (let day = first, i = 0; i < opts.weeks * 7; i++) {
          days.push(keyOf(day))
          day = addDays(first, i + 1)
        }
        todayIdx = days.indexOf(tk)

        const metricIdx = opts.metric === 'notes' ? 1 : 0
        const values = []
        let totalWords = 0
        let totalNotes = 0
        let activeDays = 0
        for (let i = 0; i <= todayIdx; i++) {
          const r = d[days[i]]
          values.push(r ? r[metricIdx] | 0 : 0)
          if (r) {
            totalWords += r[0] | 0
            totalNotes += r[1] | 0
            if (r[0] > 0 || r[1] > 0) activeDays++
          }
        }
        const level = levelFn(values)
        const st = streaks(d, tk)

        stats.textContent = ''
        const stat = (pre, value, post) => {
          const s = el('span', 'bnag-stat')
          if (pre) s.appendChild(document.createTextNode(pre + ' '))
          s.appendChild(el('b', '', value))
          if (post) s.appendChild(document.createTextNode(' ' + post))
          stats.appendChild(s)
        }
        stat('', fmt(totalWords), totalWords === 1 ? 'word' : 'words')
        stat('', fmt(activeDays), activeDays === 1 ? 'active day' : 'active days')
        stat('Streak', plural(st.cur, 'day', 'days'), '')
        stat('Longest', plural(st.best, 'day', 'days'), '')

        const grid = el('div', 'bnag-grid')
        grid.style.gridTemplateColumns = 'auto repeat(' + opts.weeks + ', var(--bnag-cell))'
        grid.style.gridTemplateRows = 'auto repeat(7, var(--bnag-cell))'
        grid.setAttribute('role', 'grid')
        grid.setAttribute('aria-label', 'Writing activity, ' + opts.weeks + ' weeks')

        // Month labels where a month's first day falls in a column.
        let lastLabelCol = -9
        for (let c = 0; c < opts.weeks; c++) {
          const colStart = dateOf(days[c * 7])
          let labelDate = null
          for (let r = 0; r < 7; r++) {
            const dd = dateOf(days[c * 7 + r])
            if (dd.getDate() === 1) { labelDate = dd; break }
          }
          // The first column names its month unless only a sliver of it is shown.
          if (!labelDate && c === 0 && colStart.getDate() <= 10) labelDate = colStart
          if (!labelDate) continue
          if (c - lastLabelCol < 3) continue
          lastLabelCol = c
          const m = el('span', 'bnag-month', dateLabel(labelDate, labelDate.getMonth() === 0 && c > 0 ? { month: 'short', year: '2-digit' } : { month: 'short' }))
          m.style.gridColumn = (c + 2) + ' / span 3'
          m.style.gridRow = '1'
          grid.appendChild(m)
        }
        // Weekday hints on alternate rows.
        for (let r = 0; r < 7; r++) {
          const wd = dateOf(days[r])
          const dow = wd.getDay()
          if (dow !== 1 && dow !== 3 && dow !== 5) continue
          const w = el('span', 'bnag-wd', dateLabel(wd, { weekday: 'short' }))
          w.style.gridColumn = '1'
          w.style.gridRow = String(r + 2)
          grid.appendChild(w)
        }

        cells = []
        for (let i = 0; i < days.length; i++) {
          if (i > todayIdx) {
            cells.push(null)
            continue
          }
          const c = el('span', 'bnag-cell')
          const r = d[days[i]]
          let l = level(values[i])
          if (!l && r && (r[0] > 0 || r[1] > 0)) l = 1
          c.setAttribute('data-l', String(l))
          c.setAttribute('data-i', String(i))
          c.setAttribute('role', 'gridcell')
          c.setAttribute('aria-selected', 'false')
          if (i === todayIdx) c.classList.add('bnag-today')
          c.style.gridColumn = String(Math.floor(i / 7) + 2)
          c.style.gridRow = String((i % 7) + 2)
          grid.appendChild(c)
          cells.push(c)
        }
        // Keep the reader's place when live data redraws the grid.
        const keepScroll = scroller.firstChild ? scroller.scrollLeft : -1
        scroller.textContent = ''
        scroller.appendChild(grid)
        if (keepScroll > 0) scroller.scrollLeft = keepScroll
        scroller.setAttribute('aria-label', 'Activity graph. Use arrow keys to move between days.')
        selected = -1
        const keep = keepKey ? days.indexOf(keepKey) : -1
        select(keep >= 0 && keep <= todayIdx ? keep : todayIdx)
      }

      const cellIndex = (target) => {
        const node = target && target.closest ? target.closest('.bnag-cell[data-i]') : null
        return node ? +node.getAttribute('data-i') : -1
      }
      const onClick = (e) => {
        const i = cellIndex(e.target)
        if (i >= 0) {
          e.stopPropagation()
          select(i)
        }
      }
      const onOver = (e) => {
        const i = cellIndex(e.target)
        if (i >= 0) describe(i)
      }
      const onLeave = () => describe(selected)
      const onKey = (e) => {
        const step = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7, Home: -100000, End: 100000 }[e.key]
        if (step === undefined) return
        e.preventDefault()
        e.stopPropagation()
        let next = selected + step
        if (next < 0) next = step === -100000 ? 0 : selected
        if (next > todayIdx) next = step === 100000 ? todayIdx : selected
        select(next)
        if (cells[next] && cells[next].scrollIntoView) {
          try { cells[next].scrollIntoView({ block: 'nearest', inline: 'nearest' }) } catch (err) { /* old engines */ }
        }
      }
      scroller.addEventListener('click', onClick)
      scroller.addEventListener('mouseover', onOver)
      scroller.addEventListener('mouseleave', onLeave)
      scroller.addEventListener('keydown', onKey)

      draw()
      listeners.add(draw)
      // Show the most recent weeks first; older weeks scroll in from the left.
      let frame = 0
      if (typeof window.requestAnimationFrame === 'function') {
        frame = window.requestAnimationFrame(() => {
          frame = 0
          scroller.scrollLeft = scroller.scrollWidth
        })
      }
      return () => {
        if (frame && typeof window.cancelAnimationFrame === 'function') window.cancelAnimationFrame(frame)
        listeners.delete(draw)
        root.remove()
      }
    }

    // ---------- code block ----------
    ctx.registerCodeBlockRenderer('activity', (host, source, context) => {
      flush()
      return mountGraph(host, parseOptions(source), !!(context && context.editor))
    })

    // ---------- dialog ----------
    let closeDialog = null
    const closeIcon = () => {
      const x = el('span', 'bnag-x')
      x.setAttribute('aria-hidden', 'true')
      return x
    }

    const openDialog = () => {
      if (closeDialog) return
      flush()
      const opts = { weeks: 53, metric: 'words', start: 0 }
      try {
        const saved = ctx.storage.get('dialog')
        if (saved === 'notes') opts.metric = 'notes'
      } catch (e) { /* ignore */ }
      const prevFocus = document.activeElement
      const overlay = el('div', 'bnag-overlay')
      const panel = el('div', 'bnag-panel')
      panel.setAttribute('role', 'dialog')
      panel.setAttribute('aria-modal', 'true')
      panel.setAttribute('aria-label', 'Writing activity')
      panel.tabIndex = -1
      const head = el('div', 'bnag-head')
      head.appendChild(el('h2', 'bnag-title', 'Writing activity'))
      const seg = el('div', 'bnag-seg')
      seg.setAttribute('role', 'group')
      seg.setAttribute('aria-label', 'Metric')
      const body = el('div')
      let unmount = null
      const remount = () => {
        if (unmount) unmount()
        unmount = mountGraph(body, opts, true)
      }
      const segBtns = []
      const addSeg = (metric, label) => {
        const b = el('button', '', label)
        b.type = 'button'
        b.setAttribute('aria-pressed', String(opts.metric === metric))
        b.addEventListener('click', () => {
          if (opts.metric === metric) return
          opts.metric = metric
          ctx.storage.set('dialog', metric)
          segBtns.forEach((x) => x.setAttribute('aria-pressed', String(x === b)))
          remount()
        })
        segBtns.push(b)
        seg.appendChild(b)
      }
      addSeg('words', 'Words')
      addSeg('notes', 'Notes')
      const close = el('button', 'bnag-close')
      close.type = 'button'
      close.setAttribute('aria-label', 'Close')
      close.appendChild(closeIcon())
      head.appendChild(seg)
      head.appendChild(close)
      panel.appendChild(head)
      panel.appendChild(body)
      panel.appendChild(el('p', 'bnag-note', 'Recorded on this device. Add the graph to a note with /activity.'))
      overlay.appendChild(panel)

      const onKey = (e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          closeDialog()
        }
      }
      closeDialog = () => {
        closeDialog = null
        window.removeEventListener('keydown', onKey, true)
        if (unmount) unmount()
        overlay.remove()
        if (prevFocus && prevFocus.focus && document.contains(prevFocus)) {
          try { prevFocus.focus() } catch (e) { /* ignore */ }
        }
      }
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) closeDialog()
      })
      close.addEventListener('click', () => closeDialog())
      window.addEventListener('keydown', onKey, true)
      document.body.appendChild(overlay)
      remount()
      try { panel.focus() } catch (e) { /* ignore */ }
    }
    ctx.onDispose(() => {
      if (closeDialog) closeDialog()
    })

    ctx.registerActions(() => [{
      icon: 'reveal',
      title: 'Show writing activity',
      keywords: 'activity heatmap graph calendar streak contribution history words',
      run: openDialog,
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
        const block = prefix + '```activity\nweeks: 53\nmetric: words\n```\n'
        ec.insertBlockText(block, prefix ? 5 : 4, 0)
      },
    })

    // Final flush on disable so nothing typed is lost.
    ctx.onDispose(() => {
      try { flush() } catch (e) { /* ignore */ }
    })

    if (needCatchUp) scheduleFlush()
  },
}
