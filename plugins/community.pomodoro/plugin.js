// Pomodoro for Blink Note.
// A focus / short break / long break cycle in the statusbar. The timer is
// computed from wall-clock timestamps, so it stays right when the tab sleeps
// and resumes after a reload. Completed focus sessions are logged per day.

export default {
  kind: 'plugin',
  id: 'community.pomodoro',
  name: 'Pomodoro',
  description: 'Focus timer in the statusbar with short and long breaks, daily stats, and a /pomodoro log line.',
  version: '1.0.0',
  apiVersion: 1,

  activate(ctx) {
    var PREFIX = 'community.pomodoro'
    var MINUTE = 60000
    var PHASES = {
      focus: { label: 'Focus', next: 'Focus' },
      short: { label: 'Short break', next: 'Short break' },
      long: { label: 'Long break', next: 'Long break' },
    }
    var DEFAULTS = { focus: 25, short: 5, long: 15, every: 4, sound: false, autoStart: false }
    var LIMITS = { focus: [1, 120], short: [1, 60], long: [1, 90], every: [2, 12] }
    var KEEP_DAYS = 90
    var KEYS = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '') ? 'Option+Shift+P' : 'Alt+Shift+P'

    // ---------------------------------------------------------------- storage

    var readJson = function (key, fallback) {
      try {
        var raw = ctx.storage.get(key)
        if (!raw) return fallback
        var value = JSON.parse(raw)
        return value && typeof value === 'object' ? value : fallback
      } catch (e) {
        return fallback
      }
    }
    var writeJson = function (key, value) {
      try { ctx.storage.set(key, JSON.stringify(value)) } catch (e) { /* storage full or blocked */ }
    }
    var clamp = function (value, range, fallback) {
      var n = Math.round(Number(value))
      if (!isFinite(n)) return fallback
      return Math.min(range[1], Math.max(range[0], n))
    }

    var loadSettings = function () {
      var raw = readJson('settings', {})
      return {
        focus: clamp(raw.focus, LIMITS.focus, DEFAULTS.focus),
        short: clamp(raw.short, LIMITS.short, DEFAULTS.short),
        long: clamp(raw.long, LIMITS.long, DEFAULTS.long),
        every: clamp(raw.every, LIMITS.every, DEFAULTS.every),
        sound: raw.sound === true,
        autoStart: raw.autoStart === true,
      }
    }
    var settings = loadSettings()
    var phaseMs = function (phase) { return settings[phase] * MINUTE }

    // state.status: 'idle' | 'running' | 'paused'
    // running: endsAt is the wall-clock end. paused/idle: remaining is kept.
    var loadState = function () {
      var raw = readJson('state', {})
      var phase = PHASES[raw.phase] ? raw.phase : 'focus'
      var status = raw.status === 'running' || raw.status === 'paused' ? raw.status : 'idle'
      var s = {
        phase: phase,
        status: status,
        endsAt: Number(raw.endsAt) || 0,
        remaining: Number(raw.remaining) || 0,
        startedAt: Number(raw.startedAt) || 0,
        cycle: clamp(raw.cycle, [0, 999], 0),
        cycleDay: typeof raw.cycleDay === 'string' ? raw.cycleDay : '',
      }
      if (s.status === 'running' && !s.endsAt) s.status = 'idle'
      if (s.status !== 'running' && (s.remaining <= 0 || s.remaining > phaseMs(s.phase))) s.remaining = phaseMs(s.phase)
      if (s.status === 'idle') s.remaining = phaseMs(s.phase)
      return s
    }
    var state = loadState()
    var saveState = function () { writeJson('state', state) }

    var dayKey = function (time) {
      var d = new Date(time)
      return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
    }
    var loadLog = function () {
      var raw = readJson('log', {})
      var out = {}
      Object.keys(raw).forEach(function (key) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(key) && Array.isArray(raw[key])) {
          out[key] = raw[key].filter(function (e) {
            return e && typeof e.s === 'number' && typeof e.e === 'number' && typeof e.m === 'number'
          })
        }
      })
      return out
    }
    var addToLog = function (entry) {
      var log = loadLog()
      var key = dayKey(entry.e)
      if (!log[key]) log[key] = []
      log[key].push(entry)
      var cutoff = dayKey(Date.now() - KEEP_DAYS * 86400000)
      Object.keys(log).forEach(function (k) { if (k < cutoff) delete log[k] })
      writeJson('log', log)
      writeJson('last', entry)
    }
    var todayEntries = function () {
      return loadLog()[dayKey(Date.now())] || []
    }

    // ---------------------------------------------------------------- helpers

    var remainingMs = function (now) {
      if (state.status === 'running') return Math.max(0, state.endsAt - now)
      return state.remaining
    }
    var clock = function (ms) {
      var total = Math.ceil(ms / 1000)
      var m = Math.floor(total / 60)
      var s = total % 60
      return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0')
    }
    var timeOfDay = function (time) {
      var d = new Date(time)
      return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')
    }
    var duration = function (minutes) {
      if (minutes < 60) return minutes + ' min'
      var h = Math.floor(minutes / 60)
      var m = minutes % 60
      return m ? h + ' h ' + m + ' min' : h + ' h'
    }
    var nextPhaseAfter = function (phase, cycle) {
      if (phase !== 'focus') return 'focus'
      return cycle > 0 && cycle % settings.every === 0 ? 'long' : 'short'
    }

    // ---------------------------------------------------------------- sound

    var audio = null
    var AudioCtor = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : undefined
    // Browsers only allow audio after a user gesture, so the context is
    // created (or resumed) when the user starts a session.
    var unlockAudio = function () {
      if (!settings.sound || typeof AudioCtor !== 'function') return
      try {
        if (!audio) audio = new AudioCtor()
        if (audio.state === 'suspended' && typeof audio.resume === 'function') {
          var resumed = audio.resume()
          if (resumed && typeof resumed.catch === 'function') resumed.catch(function () {})
        }
      } catch (e) {
        audio = null
      }
    }
    var chime = function () {
      if (!settings.sound) return
      unlockAudio()
      if (!audio) return
      try {
        var t = audio.currentTime + 0.02
        ;[660, 880].forEach(function (freq, i) {
          var osc = audio.createOscillator()
          var gain = audio.createGain()
          var start = t + i * 0.22
          osc.type = 'sine'
          osc.frequency.value = freq
          gain.gain.setValueAtTime(0.0001, start)
          gain.gain.exponentialRampToValueAtTime(0.12, start + 0.03)
          gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.4)
          osc.connect(gain)
          gain.connect(audio.destination)
          osc.start(start)
          osc.stop(start + 0.45)
        })
      } catch (e) { /* audio is optional */ }
    }
    ctx.onDispose(function () {
      if (audio && typeof audio.close === 'function') {
        try { audio.close() } catch (e) { /* ignore */ }
      }
      audio = null
    })

    // ---------------------------------------------------------------- styles

    ctx.addStyle([
      '.bnpomo{display:inline-flex;align-items:center;margin-right:10px;font-family:var(--blinknote-font-ui);font-size:12px;color:var(--blinknote-text-muted);user-select:none;-webkit-user-select:none}',
      '.bnpomo button{appearance:none;-webkit-appearance:none;border:0;margin:0;background:transparent;color:inherit;font:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}',
      '.bnpomo-main{display:inline-flex;align-items:center;gap:6px;height:22px;padding:0 8px;border-radius:var(--blinknote-radius-pill);font-variant-numeric:tabular-nums;transition:background-color var(--blinknote-dur-fast) ease,color var(--blinknote-dur-fast) ease}',
      '.bnpomo-main:hover,.bnpomo-more:hover{background:var(--blinknote-item-hover);color:var(--blinknote-text)}',
      '.bnpomo button:focus-visible{outline:2px solid var(--blinknote-accent);outline-offset:1px}',
      '.bnpomo-dot{width:7px;height:7px;border-radius:var(--blinknote-radius-pill);box-sizing:border-box;border:1.5px solid currentColor;flex-shrink:0}',
      '.bnpomo-phase{font-weight:500}',
      '.bnpomo-more{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;padding:0;border-radius:var(--blinknote-radius-pill)}',
      '.bnpomo-chevron{width:6px;height:6px;margin-top:3px;box-sizing:border-box;border-top:1.5px solid currentColor;border-left:1.5px solid currentColor;transform:rotate(45deg);transition:transform var(--blinknote-dur-fast) ease}',
      '.bnpomo-more[aria-expanded="true"] .bnpomo-chevron{margin-top:-3px;transform:rotate(225deg)}',
      '.bnpomo[data-status="running"] .bnpomo-main{color:var(--blinknote-text)}',
      '.bnpomo[data-status="running"] .bnpomo-dot{background:var(--blinknote-accent);border-color:var(--blinknote-accent)}',
      '.bnpomo[data-status="running"][data-phase="short"] .bnpomo-dot,.bnpomo[data-status="running"][data-phase="long"] .bnpomo-dot{background:var(--blinknote-success);border-color:var(--blinknote-success)}',
      '.bnpomo[data-status="paused"] .bnpomo-dot{border-color:var(--blinknote-accent)}',
      '.bnpomo[data-status="paused"] .bnpomo-time{color:var(--blinknote-text-secondary)}',

      '.bnpomo-pop{position:fixed;z-index:var(--blinknote-z-floating,40);width:288px;max-width:calc(100vw - 16px);max-height:calc(100vh - 72px);overflow-y:auto;box-sizing:border-box;padding:14px 16px 12px;background:var(--blinknote-surface-elevated);color:var(--blinknote-text);border:1px solid var(--blinknote-border);border-radius:var(--blinknote-radius-lg);box-shadow:var(--blinknote-shadow-md);font-family:var(--blinknote-font-ui);font-size:13px;line-height:1.4;-webkit-overflow-scrolling:touch}',
      '.bnpomo-pop[hidden]{display:none}',
      '.bnpomo-pop button{appearance:none;-webkit-appearance:none;margin:0;font:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}',
      '.bnpomo-pop button:focus-visible{outline:2px solid var(--blinknote-accent);outline-offset:1px}',
      '.bnpomo-head{display:flex;align-items:center;justify-content:space-between;gap:8px}',
      '.bnpomo-title{font-size:13px;font-weight:600;color:var(--blinknote-text)}',
      '.bnpomo-sub{font-size:12px;color:var(--blinknote-text-muted)}',
      '.bnpomo-close{display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;margin:-6px -8px -6px 0;padding:0;border:0;border-radius:var(--blinknote-radius-sm);background:transparent;color:var(--blinknote-text-muted)}',
      '.bnpomo-close:hover{background:var(--blinknote-item-hover);color:var(--blinknote-text)}',
      '.bnpomo-x{position:relative;width:14px;height:14px}',
      '.bnpomo-x::before,.bnpomo-x::after{content:"";position:absolute;top:6px;left:0;width:14px;height:1.5px;border-radius:1px;background:currentColor;transform:rotate(45deg)}',
      '.bnpomo-x::after{transform:rotate(-45deg)}',
      '.bnpomo-big{margin:6px 0 10px;font-size:32px;font-weight:500;letter-spacing:-0.02em;font-variant-numeric:tabular-nums;color:var(--blinknote-text)}',
      '.bnpomo-controls{display:flex;gap:6px}',
      '.bnpomo-btn{flex:1;min-height:34px;padding:0 10px;border:1px solid var(--blinknote-border);border-radius:var(--blinknote-radius-sm);background:transparent;color:var(--blinknote-text-secondary);font-size:13px;font-weight:500;transition:background-color var(--blinknote-dur-fast) ease}',
      '.bnpomo-btn:hover{background:var(--blinknote-item-hover);color:var(--blinknote-text)}',
      '.bnpomo-btn:disabled{opacity:0.45;cursor:default;background:transparent;color:var(--blinknote-text-secondary)}',
      '.bnpomo-btn-primary{flex:1.4;border-color:var(--blinknote-accent);background:var(--blinknote-accent);color:var(--blinknote-on-accent)}',
      '.bnpomo-btn-primary:hover{background:var(--blinknote-accent-hover);border-color:var(--blinknote-accent-hover);color:var(--blinknote-on-accent)}',
      '.bnpomo-sep{height:1px;margin:12px 0;background:var(--blinknote-border-soft)}',
      '.bnpomo-label{margin-bottom:6px;font-size:11px;font-weight:600;letter-spacing:0.04em;text-transform:uppercase;color:var(--blinknote-text-faint)}',
      '.bnpomo-stat{font-size:13px;color:var(--blinknote-text-secondary)}',
      '.bnpomo-dots{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px}',
      '.bnpomo-dots span{width:8px;height:8px;border-radius:var(--blinknote-radius-pill);background:var(--blinknote-accent)}',
      '.bnpomo-dots span.bnpomo-todo{background:transparent;box-sizing:border-box;border:1.5px solid var(--blinknote-border-strong)}',
      '.bnpomo-row{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:36px}',
      '.bnpomo-row-label{color:var(--blinknote-text-secondary)}',
      '.bnpomo-stepper{display:inline-flex;align-items:center;border:1px solid var(--blinknote-border);border-radius:var(--blinknote-radius-sm)}',
      '.bnpomo-stepper button{width:30px;height:28px;padding:0;border:0;background:transparent;color:var(--blinknote-text-secondary);font-size:15px;font-weight:500}',
      '.bnpomo-stepper button:hover{background:var(--blinknote-item-hover);color:var(--blinknote-text)}',
      '.bnpomo-stepper button:disabled{opacity:0.35;cursor:default;background:transparent}',
      '.bnpomo-stepper output{min-width:52px;text-align:center;font-variant-numeric:tabular-nums;color:var(--blinknote-text)}',
      '.bnpomo-switch{position:relative;width:34px;height:20px;padding:0;border:0;border-radius:var(--blinknote-radius-pill);background:var(--blinknote-border-strong);transition:background-color var(--blinknote-dur-fast) ease;flex-shrink:0}',
      '.bnpomo-switch::after{content:"";position:absolute;top:3px;left:3px;width:14px;height:14px;border-radius:var(--blinknote-radius-pill);background:var(--blinknote-surface-elevated);box-shadow:var(--blinknote-shadow-xs);transition:transform var(--blinknote-dur-fast) ease}',
      '.bnpomo-switch[aria-checked="true"]{background:var(--blinknote-accent)}',
      '.bnpomo-switch[aria-checked="true"]::after{transform:translateX(14px)}',

      '@media (max-width: 720px), (pointer: coarse) {',
      '.bnpomo{margin-right:0}',
      '.bnpomo-main{min-height:48px;height:auto;padding:0 10px}',
      '.bnpomo-more{width:40px;height:48px}',
      '.bnpomo-phase{display:none}',
      '.bnpomo-btn{min-height:44px}',
      '.bnpomo-stepper button{width:44px;height:40px}',
      '.bnpomo-row{min-height:48px}',
      '.bnpomo-switch{width:44px;height:26px}',
      '.bnpomo-switch::after{top:4px;left:4px;width:18px;height:18px}',
      '.bnpomo-switch[aria-checked="true"]::after{transform:translateX(18px)}',
      '.bnpomo-close{width:44px;height:44px;margin:-12px -12px -12px 0}',
      '}',
      '@media (max-width: 720px) {',
      '.bnpomo-pop{left:8px !important;right:8px !important;width:auto;max-width:none;bottom:calc(8px + env(safe-area-inset-bottom, 0px)) !important;top:auto !important}',
      '}',
      '@media (prefers-reduced-motion: reduce) {',
      '.bnpomo-main,.bnpomo-switch,.bnpomo-switch::after,.bnpomo-btn{transition:none}',
      '}',
    ].join('\n'))

    // ---------------------------------------------------------------- DOM helpers

    var el = function (tag, className, text) {
      var node = document.createElement(tag)
      if (className) node.className = className
      if (text !== undefined) node.textContent = text
      return node
    }
    // Icons are drawn with CSS so the plugin needs no markup or SVG.
    var glyph = function (className) {
      var node = el('span', className)
      node.setAttribute('aria-hidden', 'true')
      return node
    }

    // ---------------------------------------------------------------- statusbar pill

    var pill = el('div', 'bnpomo')
    var mainBtn = el('button', 'bnpomo-main')
    mainBtn.type = 'button'
    var dot = el('span', 'bnpomo-dot')
    dot.setAttribute('aria-hidden', 'true')
    var phaseText = el('span', 'bnpomo-phase')
    var timeText = el('span', 'bnpomo-time')
    mainBtn.append(dot, phaseText, timeText)
    var moreBtn = el('button', 'bnpomo-more')
    moreBtn.type = 'button'
    moreBtn.title = 'Pomodoro settings and stats'
    moreBtn.setAttribute('aria-label', 'Pomodoro settings and stats')
    moreBtn.setAttribute('aria-haspopup', 'dialog')
    moreBtn.setAttribute('aria-expanded', 'false')
    moreBtn.appendChild(glyph('bnpomo-chevron'))
    pill.append(mainBtn, moreBtn)

    // ---------------------------------------------------------------- popover

    var pop = null
    var popParts = null

    var stepper = function (key, unit) {
      var wrap = el('div', 'bnpomo-stepper')
      var minus = el('button', '', '\u2212')
      minus.type = 'button'
      var out = el('output')
      var plus = el('button', '', '+')
      plus.type = 'button'
      wrap.append(minus, out, plus)
      var update = function () {
        out.textContent = settings[key] + (unit ? ' ' + unit : '')
        minus.disabled = settings[key] <= LIMITS[key][0]
        plus.disabled = settings[key] >= LIMITS[key][1]
      }
      var step = function (delta) {
        var range = LIMITS[key]
        var size = key === 'every' || settings[key] + delta < 5 || (delta < 0 && settings[key] <= 5) ? 1 : 5
        var value = clamp(settings[key] + delta * size, range, settings[key])
        if (size === 5 && delta > 0 && settings[key] % 5) value = clamp(Math.ceil(settings[key] / 5) * 5, range, value)
        if (size === 5 && delta < 0 && settings[key] % 5) value = clamp(Math.floor(settings[key] / 5) * 5, range, value)
        updateSettings(key, value)
      }
      minus.setAttribute('aria-label', 'Decrease')
      plus.setAttribute('aria-label', 'Increase')
      minus.addEventListener('click', function () { step(-1) })
      plus.addEventListener('click', function () { step(1) })
      return { node: wrap, update: update }
    }

    var toggle = function (key, label) {
      var btn = el('button', 'bnpomo-switch')
      btn.type = 'button'
      btn.setAttribute('role', 'switch')
      btn.setAttribute('aria-label', label)
      btn.addEventListener('click', function () {
        updateSettings(key, !settings[key])
        if (key === 'sound' && settings.sound) {
          unlockAudio()
          chime()
        }
      })
      return {
        node: btn,
        update: function () { btn.setAttribute('aria-checked', settings[key] ? 'true' : 'false') },
      }
    }

    var settingRow = function (label, control) {
      var row = el('div', 'bnpomo-row')
      row.append(el('span', 'bnpomo-row-label', label), control.node)
      return row
    }

    var buildPopover = function () {
      pop = el('div', 'bnpomo-pop')
      pop.setAttribute('role', 'dialog')
      pop.setAttribute('aria-label', 'Pomodoro')
      pop.hidden = true

      var head = el('div', 'bnpomo-head')
      var headText = el('div')
      var title = el('div', 'bnpomo-title')
      var sub = el('div', 'bnpomo-sub')
      headText.append(title, sub)
      var close = el('button', 'bnpomo-close')
      close.type = 'button'
      close.setAttribute('aria-label', 'Close')
      close.appendChild(glyph('bnpomo-x'))
      close.addEventListener('click', function () { closePopover(true) })
      head.append(headText, close)

      var big = el('div', 'bnpomo-big')
      big.setAttribute('aria-live', 'off')

      var controls = el('div', 'bnpomo-controls')
      var primary = el('button', 'bnpomo-btn bnpomo-btn-primary')
      primary.type = 'button'
      var reset = el('button', 'bnpomo-btn', 'Reset')
      reset.type = 'button'
      var skip = el('button', 'bnpomo-btn', 'Skip')
      skip.type = 'button'
      primary.addEventListener('click', toggleRun)
      reset.addEventListener('click', resetPhase)
      skip.addEventListener('click', skipPhase)
      controls.append(primary, reset, skip)

      var statsLabel = el('div', 'bnpomo-label', 'Today')
      var stat = el('div', 'bnpomo-stat')
      var dots = el('div', 'bnpomo-dots')
      dots.setAttribute('aria-hidden', 'true')

      var settingsLabel = el('div', 'bnpomo-label', 'Settings')
      var controlsList = [
        stepper('focus', 'min'),
        stepper('short', 'min'),
        stepper('long', 'min'),
        stepper('every', ''),
        toggle('autoStart', 'Start the next phase automatically'),
        toggle('sound', 'Play a chime'),
      ]
      var labels = ['Focus', 'Short break', 'Long break', 'Long break every', 'Auto-start next', 'Chime when done']

      pop.append(head, big, controls, el('div', 'bnpomo-sep'), statsLabel, stat, dots, el('div', 'bnpomo-sep'), settingsLabel)
      controlsList.forEach(function (control, i) { pop.appendChild(settingRow(labels[i], control)) })

      document.body.appendChild(pop)
      popParts = { title: title, sub: sub, big: big, primary: primary, reset: reset, skip: skip, stat: stat, dots: dots, controls: controlsList }
    }

    var positionPopover = function () {
      if (!pop) return
      var rect = moreBtn.getBoundingClientRect()
      var vw = window.innerWidth || document.documentElement.clientWidth || 0
      var vh = window.innerHeight || document.documentElement.clientHeight || 0
      pop.style.top = 'auto'
      pop.style.left = 'auto'
      pop.style.right = Math.max(8, Math.round(vw - rect.right)) + 'px'
      pop.style.bottom = Math.max(8, Math.round(vh - rect.top + 6)) + 'px'
    }

    var onDocPointer = function (e) {
      if (!pop || pop.hidden) return
      if (pop.contains(e.target) || pill.contains(e.target)) return
      closePopover(false)
    }
    var onDocKey = function (e) {
      if (e.key === 'Escape' && pop && !pop.hidden) {
        e.preventDefault()
        e.stopPropagation()
        closePopover(true)
      }
    }
    var onResize = function () { positionPopover() }
    var listening = false
    var listen = function (on) {
      if (on === listening) return
      listening = on
      var method = on ? 'addEventListener' : 'removeEventListener'
      document[method]('pointerdown', onDocPointer, true)
      document[method]('keydown', onDocKey, true)
      window[method]('resize', onResize)
    }

    var openPopover = function () {
      if (!pop) buildPopover()
      pop.hidden = false
      moreBtn.setAttribute('aria-expanded', 'true')
      positionPopover()
      renderPopover(Date.now())
      listen(true)
      if (popParts && typeof popParts.primary.focus === 'function') {
        try { popParts.primary.focus({ preventScroll: true }) } catch (e) { popParts.primary.focus() }
      }
    }
    var closePopover = function (refocus) {
      if (!pop || pop.hidden) return
      pop.hidden = true
      moreBtn.setAttribute('aria-expanded', 'false')
      listen(false)
      if (refocus && typeof moreBtn.focus === 'function') moreBtn.focus()
    }
    ctx.onDispose(function () {
      listen(false)
      if (pop && pop.parentNode) pop.parentNode.removeChild(pop)
      pop = null
      popParts = null
    })

    moreBtn.addEventListener('click', function () {
      if (pop && !pop.hidden) closePopover(false)
      else openPopover()
    })

    // ---------------------------------------------------------------- rendering

    var lastPillText = ''
    var renderPill = function (now) {
      var time = clock(remainingMs(now))
      var label = PHASES[state.phase].label
      if (pill.dataset.status !== state.status) pill.dataset.status = state.status
      if (pill.dataset.phase !== state.phase) pill.dataset.phase = state.phase
      phaseText.textContent = state.status === 'idle' && state.phase === 'focus' ? '' : label
      phaseText.hidden = !phaseText.textContent
      var key = state.status + state.phase + time
      if (key === lastPillText) return
      lastPillText = key
      timeText.textContent = time
      var verb = state.status === 'running' ? 'Pause' : state.status === 'paused' ? 'Resume' : 'Start'
      var aria = verb + ' ' + label.toLowerCase() + ', ' + time + ' left'
      mainBtn.setAttribute('aria-label', aria)
      mainBtn.title = verb + ' ' + label.toLowerCase() + ' (' + KEYS + ')'
    }

    var renderPopover = function (now) {
      if (!pop || pop.hidden || !popParts) return
      var p = popParts
      p.title.textContent = PHASES[state.phase].label
      var inSet = state.cycle % settings.every
      var sub
      if (state.phase === 'focus') sub = 'Session ' + (inSet + 1) + ' of ' + settings.every
      else sub = 'Then focus session ' + ((state.phase === 'long' ? 0 : inSet) + 1) + ' of ' + settings.every
      if (state.status === 'paused') sub += ' \u00b7 paused'
      p.sub.textContent = sub
      p.big.textContent = clock(remainingMs(now))
      p.primary.textContent = state.status === 'running' ? 'Pause' : state.status === 'paused' ? 'Resume' : 'Start'
      p.skip.textContent = state.phase === 'focus' ? 'Skip' : 'Skip break'
      var pristine = state.status === 'idle' && state.remaining === phaseMs(state.phase)
      p.reset.textContent = pristine && (state.cycle > 0 || state.phase !== 'focus') ? 'Restart' : 'Reset'
      p.reset.disabled = pristine && state.cycle === 0 && state.phase === 'focus'

      var entries = todayEntries()
      var minutes = entries.reduce(function (sum, e) { return sum + e.m }, 0)
      p.stat.textContent = entries.length
        ? entries.length + (entries.length === 1 ? ' session' : ' sessions') + ' \u00b7 ' + duration(minutes)
        : 'No sessions yet'
      var want = Math.max(entries.length, settings.every * Math.ceil(Math.max(1, entries.length) / settings.every))
      if (p.dots.childElementCount !== want || p.dots.dataset.done !== String(entries.length)) {
        p.dots.textContent = ''
        for (var i = 0; i < want && i < 48; i++) {
          p.dots.appendChild(el('span', i < entries.length ? '' : 'bnpomo-todo'))
        }
        p.dots.dataset.done = String(entries.length)
      }
      p.controls.forEach(function (c) { c.update() })
    }

    var render = function () {
      var now = Date.now()
      renderPill(now)
      renderPopover(now)
    }

    // ---------------------------------------------------------------- timer

    var stopTicker = null
    var syncTicker = function () {
      if (state.status === 'running' && !stopTicker) {
        // Half-second ticks keep the display on whole seconds; the value is
        // always derived from endsAt, so throttled or skipped ticks are harmless.
        stopTicker = ctx.setInterval(tick, 500)
      } else if (state.status !== 'running' && stopTicker) {
        stopTicker()
        stopTicker = null
      }
    }

    var setPhase = function (phase) {
      state.phase = phase
      state.status = 'idle'
      state.endsAt = 0
      state.startedAt = 0
      state.remaining = phaseMs(phase)
    }

    var start = function (now) {
      if (state.status === 'running') return
      var left = state.status === 'paused' ? state.remaining : phaseMs(state.phase)
      if (state.status === 'idle' || !state.startedAt) state.startedAt = now
      // The long-break cycle starts fresh each day.
      if (state.phase === 'focus' && state.cycleDay !== dayKey(now)) {
        if (state.status === 'idle') state.cycle = 0
        state.cycleDay = dayKey(now)
      }
      state.status = 'running'
      state.endsAt = now + left
      saveState()
    }

    var complete = function (late) {
      // Another tab may already have finished this session.
      if (ctx.storage.get('state')) {
        var stored = loadState()
        if (stored.status !== 'running' || stored.endsAt !== state.endsAt || stored.phase !== state.phase) {
          state = stored
          syncTicker()
          render()
          return
        }
      }
      var finished = state.phase
      var endedAt = state.endsAt
      if (finished === 'focus') {
        var minutes = Math.max(1, Math.round((endedAt - state.startedAt) / MINUTE))
        minutes = Math.min(minutes, settings.focus)
        addToLog({ s: state.startedAt || endedAt - settings.focus * MINUTE, e: endedAt, m: minutes, n: ctx.vault.getActiveNoteId() || '' })
        state.cycle += 1
      }
      var next = nextPhaseAfter(finished, state.cycle)
      setPhase(next)
      // After a long sleep, do not silently run a break that nobody saw start.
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

    var tick = function () {
      var now = Date.now()
      if (state.status === 'running' && now >= state.endsAt) {
        complete(now - state.endsAt > MINUTE)
        return
      }
      render()
    }

    // ---------------------------------------------------------------- commands

    var toggleRun = function () {
      var now = Date.now()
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

    var resetPhase = function () {
      // A second reset while already idle starts the whole cycle over.
      if (state.status === 'idle' && state.remaining === phaseMs(state.phase)) {
        state.cycle = 0
        setPhase('focus')
      } else {
        setPhase(state.phase)
      }
      saveState()
      syncTicker()
      render()
    }

    var skipPhase = function () {
      // Skipping a focus session does not count it as done.
      setPhase(state.phase === 'focus' ? 'short' : 'focus')
      saveState()
      syncTicker()
      render()
    }

    var updateSettings = function (key, value) {
      settings[key] = value
      writeJson('settings', settings)
      if (state.status === 'idle') state.remaining = phaseMs(state.phase)
      else if (state.status === 'paused' && state.remaining > phaseMs(state.phase)) state.remaining = phaseMs(state.phase)
      saveState()
      lastPillText = ''
      render()
    }

    var lastSession = function () {
      var entry = readJson('last', null)
      if (!entry || typeof entry.s !== 'number' || typeof entry.e !== 'number' || typeof entry.m !== 'number') return null
      return entry
    }
    var logLine = function (entry) {
      var datePart = dayKey(entry.e) === dayKey(Date.now()) ? '' : dayKey(entry.e) + ' '
      return '- Pomodoro ' + datePart + timeOfDay(entry.s) + '\u2013' + timeOfDay(entry.e) + ' (' + duration(entry.m) + ' focus)'
    }

    mainBtn.addEventListener('click', toggleRun)

    ctx.registerStatusItem(pill)

    ctx.registerShortcut('alt+shift+p', toggleRun)

    ctx.registerCommand({
      id: PREFIX + '.log',
      title: 'Pomodoro log',
      description: 'Insert the last finished focus session',
      slashTrigger: 'pomodoro',
      keywords: ['pomodoro', 'timer', 'focus', 'log', 'session'],
      hint: 'Log line',
      execute: function (editorCtx) {
        var entry = lastSession()
        if (!entry) {
          ctx.toast('No finished focus session yet.')
          return
        }
        editorCtx.insertBlockText(logLine(entry))
      },
    })

    ctx.registerActions(function () {
      var now = Date.now()
      var left = clock(remainingMs(now))
      var label = PHASES[state.phase].label.toLowerCase()
      var items = []
      if (state.status === 'running') {
        items.push({ icon: 'more', title: 'Pause ' + label, meta: left + ' left', keywords: 'pomodoro timer pause stop focus', run: toggleRun })
      } else if (state.status === 'paused') {
        items.push({ icon: 'check', title: 'Resume ' + label, meta: left + ' left', keywords: 'pomodoro timer resume continue focus', run: toggleRun })
      } else {
        items.push({ icon: 'check', title: 'Start ' + label, meta: left, keywords: 'pomodoro timer start focus break', run: toggleRun })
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
      items.push({
        icon: 'settings',
        title: 'Pomodoro settings and stats',
        meta: todayEntries().length + ' today',
        keywords: 'pomodoro timer settings stats today',
        run: openPopover,
      })
      if (lastSession()) {
        items.push({
          icon: 'compose',
          title: 'Insert last Pomodoro session',
          keywords: 'pomodoro log insert session',
          run: function () {
            var entry = lastSession()
            if (entry) ctx.editor.insertText(logLine(entry))
          },
        })
      }
      return items
    })

    // ---------------------------------------------------------------- wake-ups

    // Timers are throttled in background tabs; catch up as soon as the page is
    // visible again, and follow changes made in another tab.
    var onVisible = function () {
      if (document.visibilityState === 'visible' || document.visibilityState === undefined) tick()
    }
    var stateKeySuffix = ':' + PREFIX + ':'
    var onStorage = function (e) {
      if (!e.key || e.key.indexOf(stateKeySuffix) < 0) return
      var tail = e.key.slice(e.key.lastIndexOf(':') + 1)
      if (tail === 'settings') settings = loadSettings()
      if (tail === 'state' || tail === 'settings') state = loadState()
      lastPillText = ''
      syncTicker()
      render()
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    window.addEventListener('storage', onStorage)
    ctx.onDispose(function () {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
      window.removeEventListener('storage', onStorage)
    })

    // A session that ended while the app was closed is completed quietly.
    if (state.status === 'running' && Date.now() >= state.endsAt) {
      complete(true)
    } else {
      syncTicker()
      render()
    }
  },
}
