// Pomodoro 2.0 for Blink Note.
// A calm focus / short break / long break timer in the statusbar with a
// viewport-safe quick popover, a full Pomodoro page (7-day chart, streaks,
// session log with note links, and settings), and a /pomodoro log line.
// Timing is derived from wall-clock timestamps so it stays accurate across
// background throttling, sleep, reloads, and multiple tabs.

const ID = 'community.pomodoro'
const VIEW = 'pomodoro'
const MINUTE = 60000
const DAY_MS = 86400000
const KEEP_DAYS = 90
const SVG_NS = 'http://www.w3.org/2000/svg'

const PHASES = {
  focus: { label: 'Focus', short: 'Focus' },
  short: { label: 'Short break', short: 'Short' },
  long: { label: 'Long break', short: 'Long' },
}
const PHASE_ORDER = ['focus', 'short', 'long']
const DEFAULTS = { focus: 25, short: 5, long: 15, every: 4, sound: false, autoStart: false }
const LIMITS = { focus: [1, 120], short: [1, 60], long: [1, 90], every: [2, 12] }
const PRESETS = [
  { label: '25 / 5', focus: 25, short: 5, long: 15, every: 4 },
  { label: '50 / 10', focus: 50, short: 10, long: 20, every: 3 },
  { label: '15 / 3', focus: 15, short: 3, long: 10, every: 4 },
]

const isApple = () => {
  try { return /Mac|iPhone|iPad/.test(navigator.platform || '') } catch (e) { return false }
}
const SHORTCUT_LABEL = isApple() ? 'Option+Shift+P' : 'Alt+Shift+P'

const pad = (n) => (n < 10 ? '0' : '') + n
const dayKey = (time) => {
  const d = new Date(time)
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
}
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
const startOfToday = () => {
  const n = new Date()
  return new Date(n.getFullYear(), n.getMonth(), n.getDate())
}
const dateLabel = (d, opts) => {
  try { return d.toLocaleDateString(undefined, opts) } catch (e) { return dayKey(d.getTime()) }
}
const clamp = (value, range, fallback) => {
  const n = Math.round(Number(value))
  if (!isFinite(n)) return fallback
  return Math.min(range[1], Math.max(range[0], n))
}
const clock = (ms) => {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const m = Math.floor(total / 60)
  const s = total % 60
  return pad(m) + ':' + pad(s)
}
const timeOfDay = (time) => {
  const d = new Date(time)
  return pad(d.getHours()) + ':' + pad(d.getMinutes())
}
const duration = (minutes) => {
  if (minutes < 60) return minutes + ' min'
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return m ? h + ' h ' + m + ' min' : h + ' h'
}
const shortDuration = (minutes) => {
  if (minutes <= 0) return '0m'
  if (minutes < 60) return minutes + 'm'
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return m ? h + 'h ' + m + 'm' : h + 'h'
}

function el(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined && text !== null) node.textContent = text
  return node
}

const ICONS = {
  chevronUp: ['M6 15l6-6 6 6'],
  close: ['M18 6L6 18', 'M6 6l12 12'],
  settings: [
    'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
    'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.08a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z',
  ],
  expand: ['M15 3h6v6', 'M9 21H3v-6', 'M21 3l-7 7', 'M3 21l7-7'],
}

function svgIcon(name, size) {
  const s = document.createElementNS(SVG_NS, 'svg')
  s.setAttribute('viewBox', '0 0 24 24')
  s.setAttribute('width', String(size || 15))
  s.setAttribute('height', String(size || 15))
  s.setAttribute('fill', 'none')
  s.setAttribute('stroke', 'currentColor')
  s.setAttribute('stroke-width', '1.75')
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

function createRing(size, strokeWidth) {
  const r = (size - strokeWidth) / 2
  const c = 2 * Math.PI * r
  const svg = document.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('viewBox', '0 0 ' + size + ' ' + size)
  svg.setAttribute('width', String(size))
  svg.setAttribute('height', String(size))
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('focusable', 'false')
  svg.setAttribute('class', 'bnpomo-ring-svg')

  const track = document.createElementNS(SVG_NS, 'circle')
  track.setAttribute('cx', String(size / 2))
  track.setAttribute('cy', String(size / 2))
  track.setAttribute('r', String(r))
  track.setAttribute('fill', 'none')
  track.setAttribute('stroke-width', String(strokeWidth))
  track.setAttribute('class', 'bnpomo-ring-track')

  const prog = document.createElementNS(SVG_NS, 'circle')
  prog.setAttribute('cx', String(size / 2))
  prog.setAttribute('cy', String(size / 2))
  prog.setAttribute('r', String(r))
  prog.setAttribute('fill', 'none')
  prog.setAttribute('stroke-width', String(strokeWidth))
  prog.setAttribute('stroke-linecap', 'round')
  prog.setAttribute('stroke-dasharray', String(c))
  prog.setAttribute('stroke-dashoffset', String(c))
  prog.setAttribute('class', 'bnpomo-ring-fill')

  svg.append(track, prog)
  return {
    svg,
    setProgress(frac) {
      const clamped = Math.max(0, Math.min(1, frac))
      prog.setAttribute('stroke-dashoffset', String(c * (1 - clamped)))
    },
  }
}

const CSS = `
/* Statusbar pill */
.bnpomo { display: inline-flex; align-items: center; gap: 1px; margin-right: 8px; font-family: var(--blinknote-font-ui); font-size: var(--blinknote-text-sm); color: var(--blinknote-text-muted); user-select: none; -webkit-user-select: none; }
.bnpomo button { appearance: none; -webkit-appearance: none; border: 0; margin: 0; background: transparent; color: inherit; font: inherit; cursor: pointer; -webkit-tap-highlight-color: transparent; }
.bnpomo button:focus-visible { outline: 2px solid var(--blinknote-accent); outline-offset: 1px; }
.bnpomo-main { display: inline-flex; align-items: center; gap: 6px; height: 22px; padding: 0 7px; border-radius: var(--blinknote-radius-pill); font-variant-numeric: tabular-nums; white-space: nowrap; transition: background-color var(--blinknote-dur-fast) ease, color var(--blinknote-dur-fast) ease; }
.bnpomo-main:hover, .bnpomo-more:hover, .bnpomo-more[aria-expanded='true'] { background: var(--blinknote-item-hover); color: var(--blinknote-text); }
.bnpomo-dot { width: 7px; height: 7px; border-radius: var(--blinknote-radius-pill); box-sizing: border-box; border: 1.5px solid currentColor; flex-shrink: 0; transition: background-color var(--blinknote-dur-fast) ease, border-color var(--blinknote-dur-fast) ease; }
.bnpomo-phase { font-weight: 500; }
.bnpomo-more { display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px; padding: 0; border-radius: var(--blinknote-radius-pill); transition: background-color var(--blinknote-dur-fast) ease, color var(--blinknote-dur-fast) ease; }
.bnpomo-more svg { transition: transform var(--blinknote-dur-fast) ease; }
.bnpomo-more[aria-expanded='true'] svg { transform: rotate(180deg); }
.bnpomo[data-status='running'] .bnpomo-main { color: var(--blinknote-text); }
.bnpomo[data-status='running'] .bnpomo-dot { background: var(--blinknote-accent); border-color: var(--blinknote-accent); }
.bnpomo[data-status='running'][data-phase='short'] .bnpomo-dot, .bnpomo[data-status='running'][data-phase='long'] .bnpomo-dot { background: var(--blinknote-success); border-color: var(--blinknote-success); }
.bnpomo[data-status='paused'] .bnpomo-dot { border-color: var(--blinknote-accent); }
.bnpomo[data-status='paused'][data-phase='short'] .bnpomo-dot, .bnpomo[data-status='paused'][data-phase='long'] .bnpomo-dot { border-color: var(--blinknote-success); }
.bnpomo[data-status='paused'] .bnpomo-time { color: var(--blinknote-text-secondary); }

/* Shared primitives */
.bnpomo-pop *, .bnpomo-pop *::before, .bnpomo-pop *::after, .bnpomo-page *, .bnpomo-page *::before, .bnpomo-page *::after { box-sizing: border-box; }
.bnpomo-pop button, .bnpomo-page button { appearance: none; -webkit-appearance: none; margin: 0; font-family: inherit; cursor: pointer; -webkit-tap-highlight-color: transparent; }
.bnpomo-pop button:focus-visible, .bnpomo-page button:focus-visible { outline: 2px solid var(--blinknote-accent); outline-offset: 1px; }

.bnpomo-seg { display: inline-flex; padding: 2px; gap: 2px; border-radius: var(--blinknote-radius-sm); border: 1px solid var(--blinknote-border); background: var(--blinknote-surface); }
.bnpomo-seg button { border: 0; padding: 4px 10px; min-height: 26px; border-radius: var(--blinknote-radius-xs); background: transparent; color: var(--blinknote-text-muted); font-size: var(--blinknote-text-sm); font-weight: 500; white-space: nowrap; transition: background-color var(--blinknote-dur-fast) ease, color var(--blinknote-dur-fast) ease; }
.bnpomo-seg button:hover { color: var(--blinknote-text); }
.bnpomo-seg button[aria-pressed='true'] { background: var(--blinknote-surface-elevated); color: var(--blinknote-text); box-shadow: var(--blinknote-shadow-xs); }

.bnpomo-icon-btn { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0; border: 0; border-radius: var(--blinknote-radius-sm); background: transparent; color: var(--blinknote-text-muted); transition: background-color var(--blinknote-dur-fast) ease, color var(--blinknote-dur-fast) ease; }
.bnpomo-icon-btn:hover { background: var(--blinknote-item-hover); color: var(--blinknote-text); }
.bnpomo-icon-btn[aria-pressed='true'] { background: var(--blinknote-accent-soft); color: var(--blinknote-accent); }

.bnpomo-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 34px; padding: 0 12px; border: 1px solid var(--blinknote-border); border-radius: var(--blinknote-radius-sm); background: transparent; color: var(--blinknote-text-secondary); font-size: var(--blinknote-text-sm); font-weight: 500; white-space: nowrap; transition: background-color var(--blinknote-dur-fast) ease, border-color var(--blinknote-dur-fast) ease, color var(--blinknote-dur-fast) ease; }
.bnpomo-btn:hover { background: var(--blinknote-item-hover); color: var(--blinknote-text); }
.bnpomo-btn:disabled { opacity: 0.4; cursor: default; background: transparent; color: var(--blinknote-text-secondary); }
.bnpomo-btn-primary { border-color: var(--blinknote-accent); background: var(--blinknote-accent); color: var(--blinknote-on-accent); }
.bnpomo-btn-primary:hover { background: var(--blinknote-accent-hover); border-color: var(--blinknote-accent-hover); color: var(--blinknote-on-accent); }
[data-phase='short'] .bnpomo-btn-primary, [data-phase='long'] .bnpomo-btn-primary { border-color: var(--blinknote-success); background: var(--blinknote-success); }
[data-phase='short'] .bnpomo-btn-primary:hover, [data-phase='long'] .bnpomo-btn-primary:hover { opacity: 0.92; }

.bnpomo-ring-svg { transform: rotate(-90deg); display: block; }
.bnpomo-ring-track { stroke: var(--blinknote-border); }
.bnpomo-ring-fill { stroke: var(--blinknote-accent); transition: stroke-dashoffset 220ms linear, stroke var(--blinknote-dur-fast) ease; }
[data-phase='short'] .bnpomo-ring-fill, [data-phase='long'] .bnpomo-ring-fill { stroke: var(--blinknote-success); }

.bnpomo-dots { display: inline-flex; align-items: center; gap: 5px; }
.bnpomo-dots span { width: 7px; height: 7px; border-radius: var(--blinknote-radius-pill); background: var(--blinknote-accent); }
.bnpomo-dots span.bnpomo-todo { background: transparent; border: 1.5px solid var(--blinknote-border-strong); }

.bnpomo-presets { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 10px; }
.bnpomo-chip { padding: 4px 10px; border: 1px solid var(--blinknote-border); border-radius: var(--blinknote-radius-pill); background: transparent; color: var(--blinknote-text-secondary); font-size: var(--blinknote-text-sm); font-weight: 500; font-variant-numeric: tabular-nums; transition: background-color var(--blinknote-dur-fast) ease, border-color var(--blinknote-dur-fast) ease, color var(--blinknote-dur-fast) ease; }
.bnpomo-chip:hover { background: var(--blinknote-item-hover); color: var(--blinknote-text); }
.bnpomo-chip[aria-pressed='true'] { border-color: var(--blinknote-accent); background: var(--blinknote-accent-soft); color: var(--blinknote-text); }

.bnpomo-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; min-height: 36px; }
.bnpomo-row-label { font-size: var(--blinknote-text-sm); color: var(--blinknote-text-secondary); }
.bnpomo-stepper { display: inline-flex; align-items: center; border: 1px solid var(--blinknote-border); border-radius: var(--blinknote-radius-sm); overflow: hidden; flex-shrink: 0; }
.bnpomo-stepper button { width: 28px; height: 28px; padding: 0; border: 0; background: transparent; color: var(--blinknote-text-secondary); font-size: var(--blinknote-text-md); font-weight: 500; line-height: 1; }
.bnpomo-stepper button:hover { background: var(--blinknote-item-hover); color: var(--blinknote-text); }
.bnpomo-stepper button:disabled { opacity: 0.35; cursor: default; background: transparent; }
.bnpomo-stepper output { min-width: 52px; text-align: center; font-size: var(--blinknote-text-sm); font-variant-numeric: tabular-nums; color: var(--blinknote-text); }

.bnpomo-switch { position: relative; width: 34px; height: 20px; padding: 0; border: 0; border-radius: var(--blinknote-radius-pill); background: var(--blinknote-border-strong); transition: background-color var(--blinknote-dur-fast) ease; flex-shrink: 0; }
.bnpomo-switch::after { content: ''; position: absolute; top: 3px; left: 3px; width: 14px; height: 14px; border-radius: var(--blinknote-radius-pill); background: var(--blinknote-surface-elevated); box-shadow: var(--blinknote-shadow-xs); transition: transform var(--blinknote-dur-fast) ease; }
.bnpomo-switch[aria-checked='true'] { background: var(--blinknote-accent); }
.bnpomo-switch[aria-checked='true']::after { transform: translateX(14px); }

/* Quick Popover */
.bnpomo-pop { position: fixed; z-index: var(--blinknote-z-floating, 40); width: 304px; max-width: calc(100vw - 16px); max-height: calc(100vh - 24px); overflow-y: auto; padding: 14px 16px; background: var(--blinknote-surface-elevated); color: var(--blinknote-text); border: 1px solid var(--blinknote-border); border-radius: var(--blinknote-radius-lg); box-shadow: var(--blinknote-shadow-md); font-family: var(--blinknote-font-ui); font-size: var(--blinknote-text-sm); line-height: 1.4; -webkit-overflow-scrolling: touch; }
.bnpomo-pop[hidden] { display: none; }
.bnpomo-pop.bnpomo-sheet { left: 8px; right: 8px; width: auto; max-width: none; top: auto; bottom: calc(8px + env(safe-area-inset-bottom, 0px)); border-radius: var(--blinknote-radius-xl); box-shadow: var(--blinknote-shadow-lg); }
.bnpomo-pop-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 12px; }
.bnpomo-pop-tools { display: inline-flex; align-items: center; gap: 2px; flex-shrink: 0; }
.bnpomo-pop-title { font-size: var(--blinknote-text-base); font-weight: 600; color: var(--blinknote-text); }
.bnpomo-pop-hero { display: flex; flex-direction: column; align-items: center; padding: 6px 0 12px; }
.bnpomo-pop-clock { font-size: 36px; font-weight: 500; letter-spacing: -0.02em; line-height: 1.1; font-variant-numeric: tabular-nums; color: var(--blinknote-text); }
.bnpomo-pop-meta { display: flex; align-items: center; gap: 8px; margin-top: 6px; font-size: var(--blinknote-text-sm); color: var(--blinknote-text-muted); }
.bnpomo-bar { width: 100%; height: 4px; margin: 12px 0 14px; border-radius: var(--blinknote-radius-pill); background: var(--blinknote-border-soft); overflow: hidden; }
.bnpomo-bar-fill { height: 100%; width: 0%; border-radius: var(--blinknote-radius-pill); background: var(--blinknote-accent); transition: width 220ms linear, background-color var(--blinknote-dur-fast) ease; }
[data-phase='short'] .bnpomo-bar-fill, [data-phase='long'] .bnpomo-bar-fill { background: var(--blinknote-success); }
.bnpomo-pop-controls { display: flex; gap: 6px; }
.bnpomo-pop-controls .bnpomo-btn-primary { flex: 1.5; }
.bnpomo-pop-controls .bnpomo-btn { flex: 1; }
.bnpomo-pop-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--blinknote-border-soft); font-size: var(--blinknote-text-sm); color: var(--blinknote-text-muted); }
.bnpomo-link-btn { border: 0; padding: 2px 6px; margin: -2px -6px; border-radius: var(--blinknote-radius-xs); background: transparent; color: var(--blinknote-text-secondary); font-size: var(--blinknote-text-sm); font-weight: 500; }
.bnpomo-link-btn:hover { background: var(--blinknote-item-hover); color: var(--blinknote-text); }

/* Full Pomodoro Page */
.bnpomo-page { color: var(--blinknote-text); font-family: var(--blinknote-font-ui); font-size: var(--blinknote-text-base); line-height: 1.45; }
.bnpomo-stage { display: flex; flex-direction: column; align-items: center; padding: 24px 20px 22px; border: 1px solid var(--blinknote-border); border-radius: var(--blinknote-radius-lg); margin-bottom: 16px; }
.bnpomo-ring-wrap { position: relative; display: flex; align-items: center; justify-content: center; margin: 20px 0 18px; }
.bnpomo-ring-center { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; pointer-events: none; }
.bnpomo-stage-clock { font-size: 42px; font-weight: 500; letter-spacing: -0.02em; line-height: 1.1; font-variant-numeric: tabular-nums; color: var(--blinknote-text); }
.bnpomo-stage-sub { margin-top: 6px; font-size: var(--blinknote-text-sm); color: var(--blinknote-text-muted); }
.bnpomo-stage-dots { margin-top: 8px; }
.bnpomo-stage-controls { display: flex; align-items: center; justify-content: center; gap: 8px; width: 100%; max-width: 320px; }
.bnpomo-stage-controls .bnpomo-btn { min-height: 38px; padding: 0 16px; font-size: var(--blinknote-text-base); }
.bnpomo-stage-controls .bnpomo-btn-primary { flex: 1.4; }
.bnpomo-stage-hint { margin: 12px 0 0; font-size: var(--blinknote-text-xs); color: var(--blinknote-text-faint); }

.bnpomo-tiles { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); border: 1px solid var(--blinknote-border); border-radius: var(--blinknote-radius-lg); margin-bottom: 16px; overflow: hidden; }
.bnpomo-tile { padding: 14px 16px; min-width: 0; border-left: 1px solid var(--blinknote-border); }
.bnpomo-tile:first-child { border-left: 0; }
.bnpomo-tile-label { margin: 0 0 4px; font-size: var(--blinknote-text-sm); color: var(--blinknote-text-muted); }
.bnpomo-tile-value { margin: 0; font-size: var(--blinknote-text-xl); font-weight: 500; letter-spacing: -0.01em; line-height: 1.2; font-variant-numeric: tabular-nums; }
.bnpomo-tile-sub { margin: 3px 0 0; font-size: var(--blinknote-text-sm); color: var(--blinknote-text-muted); font-variant-numeric: tabular-nums; }

.bnpomo-cols { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 16px; }
.bnpomo-card { border: 1px solid var(--blinknote-border); border-radius: var(--blinknote-radius-lg); padding: 16px 18px; min-width: 0; }
.bnpomo-card + .bnpomo-card { margin-top: 16px; }
.bnpomo-cols > .bnpomo-card { margin-top: 0; }
.bnpomo-card-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin-bottom: 12px; }
.bnpomo-card-title { margin: 0; font-size: var(--blinknote-text-base); font-weight: 600; color: var(--blinknote-text); }
.bnpomo-card-meta { font-size: var(--blinknote-text-sm); color: var(--blinknote-text-muted); font-variant-numeric: tabular-nums; }

.bnpomo-week { display: flex; align-items: flex-end; gap: 8px; padding-top: 4px; }
.bnpomo-day { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: center; gap: 5px; }
.bnpomo-col { position: relative; width: 100%; max-width: 32px; height: 76px; border-radius: var(--blinknote-radius-xs); background: var(--blinknote-surface-subtle); overflow: hidden; }
.bnpomo-col i { position: absolute; left: 0; right: 0; bottom: 0; border-radius: var(--blinknote-radius-xs); background: var(--blinknote-accent); opacity: 0.78; }
.bnpomo-col.bnpomo-now { box-shadow: inset 0 0 0 1px var(--blinknote-border-strong); }
.bnpomo-col.bnpomo-now i { opacity: 1; }
.bnpomo-day-num { font-size: var(--blinknote-text-xs); color: var(--blinknote-text-secondary); font-variant-numeric: tabular-nums; white-space: nowrap; }
.bnpomo-day-wd { font-size: var(--blinknote-text-xs); color: var(--blinknote-text-muted); white-space: nowrap; }
.bnpomo-day-now { color: var(--blinknote-text); font-weight: 600; }

.bnpomo-log { display: flex; flex-direction: column; gap: 4px; }
.bnpomo-log-item { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 7px 8px; margin: 0 -8px; border-radius: var(--blinknote-radius-sm); font-size: var(--blinknote-text-sm); }
.bnpomo-log-time { color: var(--blinknote-text-muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
.bnpomo-log-note { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--blinknote-text-secondary); text-align: left; border: 0; padding: 2px 4px; border-radius: var(--blinknote-radius-xs); background: transparent; font-size: var(--blinknote-text-sm); }
button.bnpomo-log-note:hover { background: var(--blinknote-item-hover); color: var(--blinknote-text); }
.bnpomo-log-dur { font-weight: 500; font-variant-numeric: tabular-nums; color: var(--blinknote-text); white-space: nowrap; }
.bnpomo-empty { margin: 4px 0 0; font-size: var(--blinknote-text-sm); color: var(--blinknote-text-muted); }

@media (max-width: 680px) {
  .bnpomo-cols { grid-template-columns: minmax(0, 1fr); }
  .bnpomo-tile { padding: 12px; }
}
@media (max-width: 720px), (pointer: coarse) {
  .bnpomo { margin-right: 0; }
  .bnpomo-main { min-height: 44px; height: auto; padding: 0 10px; }
  .bnpomo-more { width: 38px; height: 44px; }
  .bnpomo-phase { display: none; }
  .bnpomo-btn { min-height: 42px; }
  .bnpomo-icon-btn { width: 36px; height: 36px; }
  .bnpomo-stepper button { width: 40px; height: 38px; }
  .bnpomo-row { min-height: 44px; }
  .bnpomo-switch { width: 42px; height: 24px; }
  .bnpomo-switch::after { top: 3px; left: 3px; width: 18px; height: 18px; }
  .bnpomo-switch[aria-checked='true']::after { transform: translateX(18px); }
}
@media (prefers-reduced-motion: reduce) {
  .bnpomo-main, .bnpomo-more, .bnpomo-more svg, .bnpomo-dot, .bnpomo-switch, .bnpomo-switch::after, .bnpomo-btn, .bnpomo-ring-fill, .bnpomo-bar-fill { transition: none; }
}
`

export default {
  kind: 'plugin',
  id: ID,
  name: 'Pomodoro',
  description: 'Focus timer in the statusbar with a quick popover, a full Pomodoro page with 7-day stats and session history, and a /pomodoro log line.',
  version: '2.0.0',
  apiVersion: 2,

  activate(ctx) {
    // ---------------------------------------------------------------- storage

    const readJson = (key, fallback) => {
      try {
        const raw = ctx.storage.get(key)
        if (!raw) return fallback
        const value = JSON.parse(raw)
        return value && typeof value === 'object' ? value : fallback
      } catch (e) {
        return fallback
      }
    }
    const writeJson = (key, value) => {
      try { ctx.storage.set(key, JSON.stringify(value)) } catch (e) { /* storage full or blocked */ }
    }

    const loadSettings = () => {
      const raw = readJson('settings', {})
      return {
        focus: clamp(raw.focus, LIMITS.focus, DEFAULTS.focus),
        short: clamp(raw.short, LIMITS.short, DEFAULTS.short),
        long: clamp(raw.long, LIMITS.long, DEFAULTS.long),
        every: clamp(raw.every, LIMITS.every, DEFAULTS.every),
        sound: raw.sound === true,
        autoStart: raw.autoStart === true,
      }
    }
    let settings = loadSettings()
    const phaseMs = (phase) => settings[phase] * MINUTE

    const loadState = () => {
      const raw = readJson('state', {})
      const phase = PHASES[raw.phase] ? raw.phase : 'focus'
      const status = raw.status === 'running' || raw.status === 'paused' ? raw.status : 'idle'
      const s = {
        phase,
        status,
        endsAt: Number(raw.endsAt) || 0,
        remaining: Number(raw.remaining) || 0,
        startedAt: Number(raw.startedAt) || 0,
        plannedMs: Number(raw.plannedMs) || 0,
        cycle: clamp(raw.cycle, [0, 999], 0),
        cycleDay: typeof raw.cycleDay === 'string' ? raw.cycleDay : '',
      }
      if (s.status === 'running' && !s.endsAt) s.status = 'idle'
      if (s.status !== 'running' && (s.remaining <= 0 || s.remaining > phaseMs(s.phase))) s.remaining = phaseMs(s.phase)
      if (s.status === 'idle') {
        s.remaining = phaseMs(s.phase)
        s.plannedMs = s.remaining
      } else if (!s.plannedMs || s.plannedMs < s.remaining) {
        s.plannedMs = Math.max(phaseMs(s.phase), s.remaining)
      }
      return s
    }
    let state = loadState()
    const saveState = () => writeJson('state', state)

    const loadLog = () => {
      const raw = readJson('log', {})
      const out = {}
      const keys = Object.keys(raw)
      for (let i = 0; i < keys.length; i++) {
        const key = keys[i]
        if (/^\d{4}-\d{2}-\d{2}$/.test(key) && Array.isArray(raw[key])) {
          out[key] = raw[key].filter((e) => e && typeof e.s === 'number' && typeof e.e === 'number' && typeof e.m === 'number')
        }
      }
      return out
    }
    const addToLog = (entry) => {
      const log = loadLog()
      const key = dayKey(entry.e)
      if (!log[key]) log[key] = []
      log[key].push(entry)
      const cutoff = dayKey(Date.now() - KEEP_DAYS * DAY_MS)
      const keys = Object.keys(log)
      for (let i = 0; i < keys.length; i++) {
        if (keys[i] < cutoff) delete log[keys[i]]
      }
      writeJson('log', log)
      writeJson('last', entry)
    }
    const computeStreak = (log) => {
      const today = startOfToday()
      const tk = dayKey(today.getTime())
      let cursor = log[tk] && log[tk].length ? today : addDays(today, -1)
      let streak = 0
      for (let i = 0; i < KEEP_DAYS + 1; i++) {
        const k = dayKey(cursor.getTime())
        if (log[k] && log[k].length) {
          streak += 1
          cursor = addDays(cursor, -1)
        } else {
          break
        }
      }
      return streak
    }

    // ---------------------------------------------------------------- helpers

    const remainingMs = (now) => (state.status === 'running' ? Math.max(0, state.endsAt - now) : state.remaining)
    const totalMs = () => {
      if (state.status === 'idle') return phaseMs(state.phase)
      return Math.max(1000, state.plannedMs || phaseMs(state.phase))
    }
    const progressFrac = (now) => {
      if (state.status === 'idle') return 0
      const total = totalMs()
      const left = remainingMs(now)
      return Math.max(0, Math.min(1, (total - left) / total))
    }
    const nextPhaseAfter = (phase, cycle) => {
      if (phase !== 'focus') return 'focus'
      return cycle > 0 && cycle % settings.every === 0 ? 'long' : 'short'
    }
    const phaseSubtitle = () => {
      const inSet = state.cycle % settings.every
      let sub = state.phase === 'focus'
        ? 'Session ' + (inSet + 1) + ' of ' + settings.every
        : 'Next: focus ' + ((state.phase === 'long' ? 0 : inSet) + 1) + ' of ' + settings.every
      if (state.status === 'paused') sub += ' \u00b7 paused'
      return sub
    }
    const lastSession = () => {
      const entry = readJson('last', null)
      if (!entry || typeof entry.s !== 'number' || typeof entry.e !== 'number' || typeof entry.m !== 'number') return null
      return entry
    }
    const logLine = (entry) => {
      const datePart = dayKey(entry.e) === dayKey(Date.now()) ? '' : dayKey(entry.e) + ' '
      return '- Pomodoro ' + datePart + timeOfDay(entry.s) + '\u2013' + timeOfDay(entry.e) + ' (' + duration(entry.m) + ' focus)'
    }

    // ---------------------------------------------------------------- sound

    let audio = null
    const AudioCtor = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : undefined
    const unlockAudio = () => {
      if (!settings.sound || typeof AudioCtor !== 'function') return
      try {
        if (!audio) audio = new AudioCtor()
        if (audio.state === 'suspended' && typeof audio.resume === 'function') {
          const resumed = audio.resume()
          if (resumed && typeof resumed.catch === 'function') resumed.catch(() => {})
        }
      } catch (e) {
        audio = null
      }
    }
    const chime = () => {
      if (!settings.sound) return
      unlockAudio()
      if (!audio) return
      try {
        const t = audio.currentTime + 0.02
        ;[587.33, 880].forEach((freq, i) => {
          const osc = audio.createOscillator()
          const gain = audio.createGain()
          const start = t + i * 0.2
          osc.type = 'sine'
          osc.frequency.value = freq
          gain.gain.setValueAtTime(0.0001, start)
          gain.gain.exponentialRampToValueAtTime(0.11, start + 0.03)
          gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.42)
          osc.connect(gain)
          gain.connect(audio.destination)
          osc.start(start)
          osc.stop(start + 0.46)
        })
      } catch (e) { /* audio is optional */ }
    }
    ctx.onDispose(() => {
      if (audio && typeof audio.close === 'function') {
        try { audio.close() } catch (e) { /* ignore */ }
      }
      audio = null
    })

    // ---------------------------------------------------------------- styles

    ctx.addStyle(CSS)

    // ---------------------------------------------------------------- shared controls builders

    const buildPhaseSeg = () => {
      const seg = el('div', 'bnpomo-seg')
      seg.setAttribute('role', 'group')
      seg.setAttribute('aria-label', 'Phase')
      const buttons = {}
      for (let i = 0; i < PHASE_ORDER.length; i++) {
        const p = PHASE_ORDER[i]
        const btn = el('button', '', PHASES[p].short)
        btn.type = 'button'
        btn.addEventListener('click', () => switchPhase(p))
        buttons[p] = btn
        seg.appendChild(btn)
      }
      return {
        node: seg,
        update() {
          for (let i = 0; i < PHASE_ORDER.length; i++) {
            const p = PHASE_ORDER[i]
            buttons[p].setAttribute('aria-pressed', state.phase === p ? 'true' : 'false')
          }
        },
      }
    }

    const buildSettingsPanel = () => {
      const wrap = el('div')

      const presetsRow = el('div', 'bnpomo-presets')
      const presetBtns = PRESETS.map((preset) => {
        const btn = el('button', 'bnpomo-chip', preset.label)
        btn.type = 'button'
        btn.addEventListener('click', () => applyPreset(preset))
        presetsRow.appendChild(btn)
        return { btn, preset }
      })
      wrap.appendChild(presetsRow)

      const makeStepper = (key, unit) => {
        const box = el('div', 'bnpomo-stepper')
        const minus = el('button', '', '\u2212')
        minus.type = 'button'
        minus.setAttribute('aria-label', 'Decrease')
        const out = el('output')
        const plus = el('button', '', '+')
        plus.type = 'button'
        plus.setAttribute('aria-label', 'Increase')
        box.append(minus, out, plus)
        const step = (delta) => {
          const range = LIMITS[key]
          const cur = settings[key]
          const size = key === 'every' || cur + delta < 5 || (delta < 0 && cur <= 5) ? 1 : 5
          let value = clamp(cur + delta * size, range, cur)
          if (size === 5 && delta > 0 && cur % 5) value = clamp(Math.ceil(cur / 5) * 5, range, value)
          if (size === 5 && delta < 0 && cur % 5) value = clamp(Math.floor(cur / 5) * 5, range, value)
          updateSettings(key, value)
        }
        minus.addEventListener('click', () => step(-1))
        plus.addEventListener('click', () => step(1))
        return {
          node: box,
          update() {
            out.textContent = settings[key] + (unit ? ' ' + unit : '')
            minus.disabled = settings[key] <= LIMITS[key][0]
            plus.disabled = settings[key] >= LIMITS[key][1]
          },
        }
      }

      const makeSwitch = (key, label) => {
        const btn = el('button', 'bnpomo-switch')
        btn.type = 'button'
        btn.setAttribute('role', 'switch')
        btn.setAttribute('aria-label', label)
        btn.addEventListener('click', () => {
          updateSettings(key, !settings[key])
          if (key === 'sound' && settings.sound) {
            unlockAudio()
            chime()
          }
        })
        return {
          node: btn,
          update() {
            btn.setAttribute('aria-checked', settings[key] ? 'true' : 'false')
          },
        }
      }

      const controls = [
        { label: 'Focus', ctrl: makeStepper('focus', 'min') },
        { label: 'Short break', ctrl: makeStepper('short', 'min') },
        { label: 'Long break', ctrl: makeStepper('long', 'min') },
        { label: 'Long break every', ctrl: makeStepper('every', '') },
        { label: 'Auto-start next', ctrl: makeSwitch('autoStart', 'Start the next phase automatically') },
        { label: 'Chime when done', ctrl: makeSwitch('sound', 'Play a chime when a session finishes') },
      ]

      for (let i = 0; i < controls.length; i++) {
        const row = el('div', 'bnpomo-row')
        row.append(el('span', 'bnpomo-row-label', controls[i].label), controls[i].ctrl.node)
        wrap.appendChild(row)
      }

      return {
        node: wrap,
        update() {
          for (let i = 0; i < presetBtns.length; i++) {
            const p = presetBtns[i].preset
            const active = settings.focus === p.focus && settings.short === p.short && settings.long === p.long && settings.every === p.every
            presetBtns[i].btn.setAttribute('aria-pressed', active ? 'true' : 'false')
          }
          for (let i = 0; i < controls.length; i++) controls[i].ctrl.update()
        },
      }
    }

    const renderCycleDots = (container) => {
      const inSet = state.cycle % settings.every
      const key = settings.every + ':' + inSet
      if (container.dataset.key === key) return
      container.dataset.key = key
      container.textContent = ''
      for (let i = 0; i < settings.every; i++) {
        container.appendChild(el('span', i < inSet ? '' : 'bnpomo-todo'))
      }
    }

    // ---------------------------------------------------------------- statusbar pill

    const pill = el('div', 'bnpomo')
    const mainBtn = el('button', 'bnpomo-main')
    mainBtn.type = 'button'
    const dot = el('span', 'bnpomo-dot')
    dot.setAttribute('aria-hidden', 'true')
    const phaseText = el('span', 'bnpomo-phase')
    const timeText = el('span', 'bnpomo-time')
    mainBtn.append(dot, phaseText, timeText)

    const moreBtn = el('button', 'bnpomo-more')
    moreBtn.type = 'button'
    moreBtn.title = 'Pomodoro timer and settings'
    moreBtn.setAttribute('aria-label', 'Pomodoro timer and settings')
    moreBtn.setAttribute('aria-haspopup', 'dialog')
    moreBtn.setAttribute('aria-expanded', 'false')
    moreBtn.appendChild(svgIcon('chevronUp', 14))
    pill.append(mainBtn, moreBtn)

    // ---------------------------------------------------------------- popover

    let pop = null
    let popParts = null
    let popMode = 'timer' // 'timer' | 'settings'
    let resizeObs = null

    const hasFullView = typeof ctx.registerView === 'function' && typeof ctx.openView === 'function'

    const buildPopover = () => {
      pop = el('div', 'bnpomo-pop')
      pop.setAttribute('role', 'dialog')
      pop.setAttribute('aria-label', 'Pomodoro')
      pop.hidden = true

      const head = el('div', 'bnpomo-pop-head')
      const seg = buildPhaseSeg()
      const settingsTitle = el('span', 'bnpomo-pop-title', 'Timer settings')
      settingsTitle.hidden = true

      const tools = el('div', 'bnpomo-pop-tools')
      const gearBtn = el('button', 'bnpomo-icon-btn')
      gearBtn.type = 'button'
      gearBtn.title = 'Settings'
      gearBtn.setAttribute('aria-label', 'Timer settings')
      gearBtn.setAttribute('aria-pressed', 'false')
      gearBtn.appendChild(svgIcon('settings', 15))
      gearBtn.addEventListener('click', () => {
        popMode = popMode === 'timer' ? 'settings' : 'timer'
        syncPopMode()
        positionPopover()
      })

      let expandBtn = null
      if (hasFullView) {
        expandBtn = el('button', 'bnpomo-icon-btn')
        expandBtn.type = 'button'
        expandBtn.title = 'Open Pomodoro page'
        expandBtn.setAttribute('aria-label', 'Open Pomodoro page')
        expandBtn.appendChild(svgIcon('expand', 14))
        expandBtn.addEventListener('click', () => {
          closePopover(false)
          ctx.openView(VIEW)
        })
      }

      const closeBtn = el('button', 'bnpomo-icon-btn')
      closeBtn.type = 'button'
      closeBtn.title = 'Close'
      closeBtn.setAttribute('aria-label', 'Close')
      closeBtn.appendChild(svgIcon('close', 15))
      closeBtn.addEventListener('click', () => closePopover(true))

      tools.appendChild(gearBtn)
      if (expandBtn) tools.appendChild(expandBtn)
      tools.appendChild(closeBtn)
      head.append(seg.node, settingsTitle, tools)

      // Timer pane
      const timerPane = el('div')
      const hero = el('div', 'bnpomo-pop-hero')
      const big = el('div', 'bnpomo-pop-clock')
      big.setAttribute('aria-live', 'off')
      const meta = el('div', 'bnpomo-pop-meta')
      const sub = el('span')
      const dots = el('div', 'bnpomo-dots')
      dots.setAttribute('aria-hidden', 'true')
      meta.append(sub, dots)
      const bar = el('div', 'bnpomo-bar')
      const barFill = el('div', 'bnpomo-bar-fill')
      bar.appendChild(barFill)
      hero.append(big, meta, bar)

      const controls = el('div', 'bnpomo-pop-controls')
      const primary = el('button', 'bnpomo-btn bnpomo-btn-primary')
      primary.type = 'button'
      const reset = el('button', 'bnpomo-btn', 'Reset')
      reset.type = 'button'
      const skip = el('button', 'bnpomo-btn', 'Skip')
      skip.type = 'button'
      primary.addEventListener('click', toggleRun)
      reset.addEventListener('click', resetPhase)
      skip.addEventListener('click', skipPhase)
      controls.append(primary, reset, skip)

      const foot = el('div', 'bnpomo-pop-foot')
      const stat = el('span')
      foot.appendChild(stat)
      if (hasFullView) {
        const statsLink = el('button', 'bnpomo-link-btn', 'Stats & history')
        statsLink.type = 'button'
        statsLink.addEventListener('click', () => {
          closePopover(false)
          ctx.openView(VIEW)
        })
        foot.appendChild(statsLink)
      }

      timerPane.append(hero, controls, foot)

      // Settings pane
      const settingsPane = buildSettingsPanel()
      settingsPane.node.hidden = true

      pop.append(head, timerPane, settingsPane.node)
      document.body.appendChild(pop)

      popParts = {
        seg,
        settingsTitle,
        gearBtn,
        timerPane,
        settingsPane,
        big,
        sub,
        dots,
        barFill,
        primary,
        reset,
        skip,
        stat,
      }
    }

    const syncPopMode = () => {
      if (!popParts) return
      const isSettings = popMode === 'settings'
      popParts.seg.node.hidden = isSettings
      popParts.settingsTitle.hidden = !isSettings
      popParts.timerPane.hidden = isSettings
      popParts.settingsPane.node.hidden = !isSettings
      popParts.gearBtn.setAttribute('aria-pressed', isSettings ? 'true' : 'false')
      if (isSettings) popParts.settingsPane.update()
    }

    const positionPopover = () => {
      if (!pop || pop.hidden) return
      const vw = window.innerWidth || document.documentElement.clientWidth || 0
      const vh = window.innerHeight || document.documentElement.clientHeight || 0

      // Narrow screens: clean bottom sheet.
      if (vw <= 560) {
        pop.classList.add('bnpomo-sheet')
        pop.style.left = ''
        pop.style.right = ''
        pop.style.top = ''
        pop.style.bottom = ''
        pop.style.width = ''
        return
      }
      pop.classList.remove('bnpomo-sheet')

      const w = Math.min(304, Math.max(240, vw - 16))
      pop.style.width = w + 'px'
      pop.style.right = 'auto'

      const rect = pill.getBoundingClientRect()
      const anchored = pill.isConnected && rect.width > 0 && rect.height > 0 &&
        rect.right > 0 && rect.left < vw && rect.bottom > 0 && rect.top < vh

      if (!anchored) {
        // Fallback when statusbar is hidden (e.g. opened from command palette).
        const popH = pop.offsetHeight || 260
        pop.style.left = Math.max(8, Math.round((vw - w) / 2)) + 'px'
        pop.style.top = Math.max(16, Math.round((vh - popH) / 2)) + 'px'
        pop.style.bottom = 'auto'
        return
      }

      // Align right edge with the statusbar pill, then clamp strictly within
      // the viewport so hiding the sidebar never clips the popover off-screen.
      let left = Math.round(rect.right - w)
      if (left + w > vw - 8) left = vw - 8 - w
      if (left < 8) left = 8
      pop.style.left = left + 'px'

      if (rect.top > vh / 2) {
        pop.style.top = 'auto'
        pop.style.bottom = Math.max(8, Math.round(vh - rect.top + 8)) + 'px'
      } else {
        pop.style.bottom = 'auto'
        pop.style.top = Math.max(8, Math.round(rect.bottom + 8)) + 'px'
      }
    }

    const onDocPointer = (e) => {
      if (!pop || pop.hidden) return
      if (pop.contains(e.target) || pill.contains(e.target)) return
      closePopover(false)
    }
    const onDocKey = (e) => {
      if (e.key === 'Escape' && pop && !pop.hidden) {
        e.preventDefault()
        e.stopPropagation()
        if (popMode === 'settings') {
          popMode = 'timer'
          syncPopMode()
          positionPopover()
        } else {
          closePopover(true)
        }
      }
    }
    const onResize = () => positionPopover()
    let listening = false
    const listen = (on) => {
      if (on === listening) return
      listening = on
      const method = on ? 'addEventListener' : 'removeEventListener'
      document[method]('pointerdown', onDocPointer, true)
      document[method]('keydown', onDocKey, true)
      window[method]('resize', onResize)
      if (on && typeof ResizeObserver === 'function') {
        resizeObs = new ResizeObserver(() => positionPopover())
        if (pill.parentElement) resizeObs.observe(pill.parentElement)
        resizeObs.observe(document.documentElement)
      } else if (!on && resizeObs) {
        resizeObs.disconnect()
        resizeObs = null
      }
    }

    const openPopover = (mode) => {
      if (!pop) buildPopover()
      popMode = mode === 'settings' ? 'settings' : 'timer'
      pop.hidden = false
      moreBtn.setAttribute('aria-expanded', 'true')
      syncPopMode()
      renderPopover(Date.now())
      positionPopover()
      listen(true)
      if (popParts && popMode === 'timer' && typeof popParts.primary.focus === 'function') {
        try { popParts.primary.focus({ preventScroll: true }) } catch (e) { popParts.primary.focus() }
      }
    }
    const closePopover = (refocus) => {
      if (!pop || pop.hidden) return
      pop.hidden = true
      moreBtn.setAttribute('aria-expanded', 'false')
      listen(false)
      if (refocus && typeof moreBtn.focus === 'function') moreBtn.focus()
    }
    ctx.onDispose(() => {
      listen(false)
      if (pop && pop.parentNode) pop.parentNode.removeChild(pop)
      pop = null
      popParts = null
    })

    moreBtn.addEventListener('click', () => {
      if (pop && !pop.hidden) closePopover(false)
      else openPopover('timer')
    })

    // ---------------------------------------------------------------- full page (API 2)

    let activePageRefresh = null

    const renderPage = (container, view) => {
      const root = el('div', 'bnpomo-page')

      // 1. Focus stage
      const stage = el('section', 'bnpomo-stage')
      const seg = buildPhaseSeg()

      const ringWrap = el('div', 'bnpomo-ring-wrap')
      const ring = createRing(196, 6)
      const ringCenter = el('div', 'bnpomo-ring-center')
      const stageClock = el('div', 'bnpomo-stage-clock')
      stageClock.setAttribute('aria-live', 'off')
      const stageSub = el('div', 'bnpomo-stage-sub')
      const stageDots = el('div', 'bnpomo-dots bnpomo-stage-dots')
      stageDots.setAttribute('aria-hidden', 'true')
      ringCenter.append(stageClock, stageSub, stageDots)
      ringWrap.append(ring.svg, ringCenter)

      const stageControls = el('div', 'bnpomo-stage-controls')
      const primary = el('button', 'bnpomo-btn bnpomo-btn-primary')
      primary.type = 'button'
      const reset = el('button', 'bnpomo-btn', 'Reset')
      reset.type = 'button'
      const skip = el('button', 'bnpomo-btn', 'Skip')
      skip.type = 'button'
      primary.addEventListener('click', toggleRun)
      reset.addEventListener('click', resetPhase)
      skip.addEventListener('click', skipPhase)
      stageControls.append(primary, reset, skip)

      const hint = el('p', 'bnpomo-stage-hint', 'Shortcut: ' + SHORTCUT_LABEL + ' to start or pause')
      stage.append(seg.node, ringWrap, stageControls, hint)

      // 2. Stat tiles
      const tiles = el('div', 'bnpomo-tiles')
      const makeTile = (label) => {
        const t = el('div', 'bnpomo-tile')
        const l = el('div', 'bnpomo-tile-label', label)
        const v = el('div', 'bnpomo-tile-value')
        const s = el('div', 'bnpomo-tile-sub')
        t.append(l, v, s)
        tiles.appendChild(t)
        return { v, s }
      }
      const tileToday = makeTile('Today')
      const tileWeek = makeTile('Last 7 days')
      const tileStreak = makeTile('Streak')

      // 3. Two-column bottom: Left (7-day chart + Today's sessions), Right (Settings)
      const cols = el('div', 'bnpomo-cols')
      const leftCol = el('div')

      const weekCard = el('section', 'bnpomo-card')
      const weekHead = el('div', 'bnpomo-card-head')
      weekHead.appendChild(el('h2', 'bnpomo-card-title', 'Last 7 days'))
      const weekMeta = el('span', 'bnpomo-card-meta')
      weekHead.appendChild(weekMeta)
      const weekBars = el('div', 'bnpomo-week')
      weekBars.setAttribute('role', 'list')
      weekCard.append(weekHead, weekBars)

      const logCard = el('section', 'bnpomo-card')
      const logHead = el('div', 'bnpomo-card-head')
      logHead.appendChild(el('h2', 'bnpomo-card-title', 'Today\u2019s sessions'))
      const logInsert = el('button', 'bnpomo-link-btn', 'Insert last')
      logInsert.type = 'button'
      logInsert.addEventListener('click', () => {
        const entry = lastSession()
        if (!entry) {
          ctx.toast('No finished focus session yet.')
          return
        }
        ctx.editor.insertText(logLine(entry))
        ctx.toast('Inserted Pomodoro log line.')
        if (view && typeof view.close === 'function') view.close()
      })
      logHead.appendChild(logInsert)
      const logList = el('div', 'bnpomo-log')
      logCard.append(logHead, logList)
      leftCol.append(weekCard, logCard)

      const settingsCard = el('section', 'bnpomo-card')
      const settingsHead = el('div', 'bnpomo-card-head')
      settingsHead.appendChild(el('h2', 'bnpomo-card-title', 'Timer settings'))
      const settingsPanel = buildSettingsPanel()
      settingsCard.append(settingsHead, settingsPanel.node)

      cols.append(leftCol, settingsCard)
      root.append(stage, tiles, cols)
      container.appendChild(root)

      let lastLogHash = ''

      const refresh = (now) => {
        stage.dataset.phase = state.phase
        stage.dataset.status = state.status
        seg.update()
        stageClock.textContent = clock(remainingMs(now))
        stageSub.textContent = phaseSubtitle()
        renderCycleDots(stageDots)
        ring.setProgress(progressFrac(now))

        primary.textContent = state.status === 'running' ? 'Pause' : state.status === 'paused' ? 'Resume' : 'Start'
        const pristine = state.status === 'idle' && state.remaining === phaseMs(state.phase)
        reset.textContent = pristine && (state.cycle > 0 || state.phase !== 'focus') ? 'Restart' : 'Reset'
        reset.disabled = pristine && state.cycle === 0 && state.phase === 'focus'
        skip.textContent = state.phase === 'focus' ? 'Skip' : 'Skip break'

        settingsPanel.update()

        // Stats & 7-day chart (only rebuild when log changes or day rolls over)
        const log = loadLog()
        const today = startOfToday()
        const tk = dayKey(today.getTime())
        const todayList = log[tk] || []
        const logHash = tk + ':' + todayList.length + ':' + Object.keys(log).length
        if (logHash === lastLogHash) return
        lastLogHash = logHash

        const todayMin = todayList.reduce((sum, e) => sum + e.m, 0)
        tileToday.v.textContent = todayMin ? shortDuration(todayMin) : '0m'
        tileToday.s.textContent = todayList.length
          ? todayList.length + (todayList.length === 1 ? ' session' : ' sessions')
          : 'No sessions yet'

        const days = []
        let weekMin = 0
        let weekCount = 0
        let topMin = settings.focus
        for (let i = 6; i >= 0; i--) {
          const d = addDays(today, -i)
          const k = dayKey(d.getTime())
          const arr = log[k] || []
          const m = arr.reduce((sum, e) => sum + e.m, 0)
          weekMin += m
          weekCount += arr.length
          if (m > topMin) topMin = m
          days.push({ d, k, m, count: arr.length })
        }

        tileWeek.v.textContent = weekMin ? shortDuration(weekMin) : '0m'
        tileWeek.s.textContent = weekCount
          ? weekCount + (weekCount === 1 ? ' session' : ' sessions')
          : 'No sessions'

        const streak = computeStreak(log)
        tileStreak.v.textContent = streak + (streak === 1 ? ' day' : ' days')
        tileStreak.s.textContent = streak > 0 ? 'Keep it going' : 'Start a session'

        weekMeta.textContent = weekMin ? duration(weekMin) + ' total' : ''
        weekBars.textContent = ''
        for (let i = 0; i < days.length; i++) {
          const r = days[i]
          const item = el('div', 'bnpomo-day')
          item.setAttribute('role', 'listitem')
          item.setAttribute('aria-label', dateLabel(r.d, { weekday: 'long', month: 'short', day: 'numeric' }) + ': ' + duration(r.m))
          const col = el('div', 'bnpomo-col' + (r.k === tk ? ' bnpomo-now' : ''))
          const fill = el('i')
          fill.style.height = (r.m > 0 ? Math.max(6, Math.round((r.m / topMin) * 100)) : 0) + '%'
          col.appendChild(fill)
          const wd = el('span', 'bnpomo-day-wd' + (r.k === tk ? ' bnpomo-day-now' : ''), r.k === tk ? 'Today' : dateLabel(r.d, { weekday: 'short' }))
          item.append(el('span', 'bnpomo-day-num', r.m ? shortDuration(r.m) : '0'), col, wd)
          weekBars.appendChild(item)
        }

        // Today's session log with note titles
        logInsert.hidden = !lastSession()
        logList.textContent = ''
        if (!todayList.length) {
          logList.appendChild(el('p', 'bnpomo-empty', 'Completed focus sessions will appear here.'))
        } else {
          const noteMap = new Map()
          const notes = ctx.vault.listNotes()
          for (let i = 0; i < notes.length; i++) noteMap.set(notes[i].id, notes[i].title || 'Untitled')

          for (let i = todayList.length - 1; i >= 0; i--) {
            const entry = todayList[i]
            const row = el('div', 'bnpomo-log-item')
            const time = el('span', 'bnpomo-log-time', timeOfDay(entry.s) + '\u2013' + timeOfDay(entry.e))
            const noteTitle = entry.n ? noteMap.get(entry.n) : null
            let mid
            if (noteTitle) {
              mid = el('button', 'bnpomo-log-note', noteTitle)
              mid.type = 'button'
              mid.title = 'Open ' + noteTitle
              const noteId = entry.n
              mid.addEventListener('click', () => {
                ctx.vault.openNote(noteId)
                if (view && typeof view.close === 'function') view.close()
              })
            } else {
              mid = el('span', 'bnpomo-log-note', 'Focus session')
            }
            const dur = el('span', 'bnpomo-log-dur', entry.m + ' min')
            row.append(time, mid, dur)
            logList.appendChild(row)
          }
        }
      }

      activePageRefresh = refresh
      refresh(Date.now())

      return () => {
        if (activePageRefresh === refresh) activePageRefresh = null
      }
    }

    if (hasFullView) {
      ctx.registerView({
        id: VIEW,
        title: 'Pomodoro',
        icon: 'timer',
        render: renderPage,
      })
    }

    // ---------------------------------------------------------------- rendering

    let lastPillKey = ''
    const renderPill = (now) => {
      const time = clock(remainingMs(now))
      const label = PHASES[state.phase].label
      if (pill.dataset.status !== state.status) pill.dataset.status = state.status
      if (pill.dataset.phase !== state.phase) pill.dataset.phase = state.phase
      phaseText.textContent = state.status === 'idle' && state.phase === 'focus' ? '' : label
      phaseText.hidden = !phaseText.textContent
      const key = state.status + state.phase + time
      if (key === lastPillKey) return
      lastPillKey = key
      timeText.textContent = time
      const verb = state.status === 'running' ? 'Pause' : state.status === 'paused' ? 'Resume' : 'Start'
      const aria = verb + ' ' + label.toLowerCase() + ', ' + time + ' left'
      mainBtn.setAttribute('aria-label', aria)
      mainBtn.title = verb + ' ' + label.toLowerCase() + ' (' + SHORTCUT_LABEL + ')'
    }

    const renderPopover = (now) => {
      if (!pop || pop.hidden || !popParts) return
      const p = popParts
      pop.dataset.phase = state.phase
      pop.dataset.status = state.status
      p.seg.update()
      p.big.textContent = clock(remainingMs(now))
      p.sub.textContent = phaseSubtitle()
      renderCycleDots(p.dots)
      p.barFill.style.width = Math.round(progressFrac(now) * 100) + '%'

      p.primary.textContent = state.status === 'running' ? 'Pause' : state.status === 'paused' ? 'Resume' : 'Start'
      p.skip.textContent = state.phase === 'focus' ? 'Skip' : 'Skip break'
      const pristine = state.status === 'idle' && state.remaining === phaseMs(state.phase)
      p.reset.textContent = pristine && (state.cycle > 0 || state.phase !== 'focus') ? 'Restart' : 'Reset'
      p.reset.disabled = pristine && state.cycle === 0 && state.phase === 'focus'

      const entries = loadLog()[dayKey(now)] || []
      const minutes = entries.reduce((sum, e) => sum + e.m, 0)
      p.stat.textContent = entries.length
        ? entries.length + (entries.length === 1 ? ' session' : ' sessions') + ' \u00b7 ' + duration(minutes)
        : 'No sessions today'

      if (popMode === 'settings') p.settingsPane.update()
    }

    const render = () => {
      const now = Date.now()
      renderPill(now)
      renderPopover(now)
      if (activePageRefresh) activePageRefresh(now)
    }

    // ---------------------------------------------------------------- timer

    let stopTicker = null
    const syncTicker = () => {
      if (state.status === 'running' && !stopTicker) {
        stopTicker = ctx.setInterval(tick, 500)
      } else if (state.status !== 'running' && stopTicker) {
        stopTicker()
        stopTicker = null
      }
    }

    const setPhase = (phase) => {
      state.phase = phase
      state.status = 'idle'
      state.endsAt = 0
      state.startedAt = 0
      state.remaining = phaseMs(phase)
      state.plannedMs = state.remaining
    }

    const start = (now) => {
      if (state.status === 'running') return
      const left = state.status === 'paused' ? state.remaining : phaseMs(state.phase)
      if (state.status === 'idle' || !state.startedAt) {
        state.startedAt = now
        state.plannedMs = left
      }
      if (state.phase === 'focus' && state.cycleDay !== dayKey(now)) {
        if (state.status === 'idle') state.cycle = 0
        state.cycleDay = dayKey(now)
      }
      state.status = 'running'
      state.endsAt = now + left
      saveState()
    }

    const complete = (late) => {
      if (ctx.storage.get('state')) {
        const stored = loadState()
        if (stored.status !== 'running' || stored.endsAt !== state.endsAt || stored.phase !== state.phase) {
          state = stored
          syncTicker()
          render()
          return
        }
      }
      const finished = state.phase
      const endedAt = state.endsAt
      if (finished === 'focus') {
        const planned = state.plannedMs || phaseMs('focus')
        const minutes = Math.max(1, Math.round(planned / MINUTE))
        addToLog({
          s: state.startedAt || endedAt - planned,
          e: endedAt,
          m: minutes,
          n: ctx.vault.getActiveNoteId() || '',
        })
        state.cycle += 1
      }
      const next = nextPhaseAfter(finished, state.cycle)
      setPhase(next)
      if (settings.autoStart && !late) start(Date.now())
      saveState()
      syncTicker()
      render()

      if (late) {
        ctx.toast((finished === 'focus' ? 'Focus session' : PHASES[finished].label) + ' finished at ' + timeOfDay(endedAt) + '.')
      } else if (finished === 'focus') {
        ctx.toast(next === 'long'
          ? 'Focus session done. Take a ' + settings.long + ' minute break.'
          : 'Focus session done. Take a ' + settings.short + ' minute break.')
      } else {
        ctx.toast('Break is over. Ready when you are.')
      }
      if (!late) chime()
    }

    const tick = () => {
      const now = Date.now()
      if (state.status === 'running' && now >= state.endsAt) {
        complete(now - state.endsAt > MINUTE)
        return
      }
      render()
    }

    // ---------------------------------------------------------------- actions

    const toggleRun = () => {
      const now = Date.now()
      if (state.status === 'running') {
        if (now >= state.endsAt) { tick(); return }
        state.remaining = Math.max(1000, state.endsAt - now)
        state.status = 'paused'
        state.endsAt = 0
        saveState()
      } else {
        unlockAudio()
        start(now)
      }
      syncTicker()
      render()
    }

    const switchPhase = (phase) => {
      if (!PHASES[phase] || (state.phase === phase && state.status === 'idle')) return
      setPhase(phase)
      saveState()
      syncTicker()
      lastPillKey = ''
      render()
    }

    const resetPhase = () => {
      if (state.status === 'idle' && state.remaining === phaseMs(state.phase)) {
        state.cycle = 0
        setPhase('focus')
      } else {
        setPhase(state.phase)
      }
      saveState()
      syncTicker()
      lastPillKey = ''
      render()
    }

    const skipPhase = () => {
      const next = state.phase === 'focus'
        ? (state.cycle > 0 && (state.cycle + 1) % settings.every === 0 ? 'long' : 'short')
        : 'focus'
      setPhase(next)
      saveState()
      syncTicker()
      lastPillKey = ''
      render()
    }

    const updateSettings = (key, value) => {
      settings[key] = value
      writeJson('settings', settings)
      if (state.status === 'idle') {
        state.remaining = phaseMs(state.phase)
        state.plannedMs = state.remaining
      } else if (state.status === 'paused' && state.remaining > phaseMs(state.phase)) {
        state.remaining = phaseMs(state.phase)
      }
      saveState()
      lastPillKey = ''
      render()
    }

    const applyPreset = (preset) => {
      settings.focus = preset.focus
      settings.short = preset.short
      settings.long = preset.long
      settings.every = preset.every
      writeJson('settings', settings)
      if (state.status === 'idle') {
        state.remaining = phaseMs(state.phase)
        state.plannedMs = state.remaining
      } else if (state.status === 'paused' && state.remaining > phaseMs(state.phase)) {
        state.remaining = phaseMs(state.phase)
      }
      saveState()
      lastPillKey = ''
      render()
    }

    mainBtn.addEventListener('click', toggleRun)
    ctx.registerStatusItem(pill)
    ctx.registerShortcut('alt+shift+p', toggleRun)

    ctx.registerCommand({
      id: ID + '.log',
      title: 'Pomodoro log',
      description: 'Insert the last finished focus session',
      slashTrigger: 'pomodoro',
      keywords: ['pomodoro', 'timer', 'focus', 'log', 'session'],
      hint: 'Log line',
      execute(editorCtx) {
        const entry = lastSession()
        if (!entry) {
          ctx.toast('No finished focus session yet.')
          return
        }
        editorCtx.insertBlockText(logLine(entry))
      },
    })

    ctx.registerActions(() => {
      const now = Date.now()
      const left = clock(remainingMs(now))
      const label = PHASES[state.phase].label.toLowerCase()
      const items = []
      if (state.status === 'running') {
        items.push({ icon: 'pause', title: 'Pause ' + label, meta: left + ' left', keywords: 'pomodoro timer pause stop focus', run: toggleRun })
      } else if (state.status === 'paused') {
        items.push({ icon: 'play', title: 'Resume ' + label, meta: left + ' left', keywords: 'pomodoro timer resume continue focus', run: toggleRun })
      } else {
        items.push({ icon: 'play', title: 'Start ' + label, meta: left, keywords: 'pomodoro timer start focus break', run: toggleRun })
      }
      if (state.status !== 'idle') {
        items.push({ icon: 'back', title: 'Reset Pomodoro', keywords: 'pomodoro timer reset restart', run: resetPhase })
      }
      items.push({
        icon: 'chevronRight',
        title: state.phase === 'focus' ? 'Skip to break' : 'Skip break',
        keywords: 'pomodoro timer skip next',
        run: skipPhase,
      })
      const todayCount = (loadLog()[dayKey(now)] || []).length
      if (hasFullView) {
        items.push({
          icon: 'timer',
          title: 'Open Pomodoro page',
          meta: todayCount + ' today',
          keywords: 'pomodoro timer stats history page',
          run: () => ctx.openView(VIEW),
        })
      }
      items.push({
        icon: 'settings',
        title: 'Pomodoro settings',
        meta: settings.focus + '/' + settings.short + ' min',
        keywords: 'pomodoro timer settings preferences',
        run: () => openPopover('settings'),
      })
      if (lastSession()) {
        items.push({
          icon: 'compose',
          title: 'Insert last Pomodoro session',
          keywords: 'pomodoro log insert session',
          run: () => {
            const entry = lastSession()
            if (entry) ctx.editor.insertText(logLine(entry))
          },
        })
      }
      return items
    })

    // ---------------------------------------------------------------- wake-ups

    const onVisible = () => {
      if (document.visibilityState === 'visible' || document.visibilityState === undefined) tick()
    }
    const stateKeySuffix = ':' + ID + ':'
    const onStorage = (e) => {
      if (!e.key || e.key.indexOf(stateKeySuffix) < 0) return
      const tail = e.key.slice(e.key.lastIndexOf(':') + 1)
      if (tail === 'settings') settings = loadSettings()
      if (tail === 'state' || tail === 'settings') state = loadState()
      lastPillKey = ''
      syncTicker()
      render()
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    window.addEventListener('storage', onStorage)
    ctx.onDispose(() => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
      window.removeEventListener('storage', onStorage)
    })

    if (state.status === 'running' && Date.now() >= state.endsAt) {
      complete(true)
    } else {
      syncTicker()
      render()
    }
  },
}
