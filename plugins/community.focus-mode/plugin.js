// Focus mode for Blink Note.
// Quiets the app chrome and dims every block except the one being written.
// Everything is done with plugin-owned <style> tags keyed on the editor's
// data-line attributes, so turning it off (or disabling the plugin) simply
// removes those styles and the app is exactly as before.

export default {
  kind: 'plugin',
  id: 'community.focus-mode',
  name: 'Focus Mode',
  description: 'Hide distractions and dim everything except the paragraph you are writing, with optional typewriter scrolling.',
  version: '1.0.0',
  apiVersion: 1,

  activate(ctx) {
    var DIM_MODES = ['paragraph', 'line', 'off']
    var DIM_LABELS = { paragraph: 'Paragraph', line: 'Line', off: 'Off' }
    var SHORTCUT = 'alt+shift+f'
    var isApple = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '')
    var KEYS = isApple ? 'Option+Shift+F' : 'Alt+Shift+F'
    var MAX_LIT_LINES = 600

    // ---------------------------------------------------------------- settings

    var read = function (key) {
      try { return ctx.storage.get(key) } catch (e) { return null }
    }
    var write = function (key, value) {
      try { ctx.storage.set(key, value) } catch (e) { /* storage blocked */ }
    }
    var enabled = read('on') === '1'
    var dim = DIM_MODES.indexOf(read('dim')) >= 0 ? read('dim') : 'paragraph'
    var typewriter = read('typewriter') === '1'

    // ---------------------------------------------------------------- block detection

    var FENCE = /^\s{0,3}(`{3,}|~{3,})/
    var HEADING = /^\s{0,3}#{1,6}(\s|$)/
    var ITEM = /^(\s*)([-*+]|\d{1,9}[.)])(\s|$)/
    var TABLE = /^\s*\|/
    var QUOTE = /^\s{0,3}>/
    var HR = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/

    var kindOf = function (raw) {
      if (!/\S/.test(raw)) return 'blank'
      if (HEADING.test(raw)) return 'heading'
      if (HR.test(raw)) return 'hr'
      if (TABLE.test(raw)) return 'table'
      if (QUOTE.test(raw)) return 'quote'
      if (ITEM.test(raw)) return 'item'
      return 'text'
    }
    var indentOf = function (raw) {
      var m = /^(\s*)/.exec(raw)
      return m ? m[1].replace(/\t/g, '    ').length : 0
    }

    // Returns [from, to] (inclusive) of the block around `line`.
    var blockAround = function (lines, line, mode) {
      var n = lines.length
      if (!n) return [0, 0]
      if (line < 0) line = 0
      if (line >= n) line = n - 1

      // Fenced code: the whole fence is one block.
      var open = -1
      var marker = ''
      for (var i = 0; i < n; i++) {
        var f = FENCE.exec(lines[i])
        if (open < 0) {
          if (f) { open = i; marker = f[1] }
        } else if (f && f[1].charAt(0) === marker.charAt(0) && f[1].length >= marker.length && !/\S/.test(lines[i].slice(lines[i].indexOf(f[1]) + f[1].length))) {
          if (line >= open && line <= i) return [open, i]
          open = -1
        }
        if (open < 0 && i >= line) break
      }
      if (open >= 0 && line >= open) return [open, n - 1]

      var kind = kindOf(lines[line])
      var from = line
      var to = line
      var extend = function (test) {
        while (from > 0 && test(lines[from - 1])) from--
        while (to < n - 1 && test(lines[to + 1])) to++
      }
      // Tables render as one element, so they always light up together.
      if (kind === 'table') {
        extend(function (raw) { return kindOf(raw) === 'table' })
        return [from, to]
      }
      if (mode === 'line' || kind === 'blank' || kind === 'heading' || kind === 'hr') return [line, line]
      if (kind === 'quote') {
        extend(function (raw) { return kindOf(raw) === 'quote' })
        return [from, to]
      }
      // Paragraph text: walk up over continuation lines.
      if (kind === 'text') {
        while (from > 0 && kindOf(lines[from - 1]) === 'text') from--
        // Text directly under a list item continues that item.
        if (from > 0 && kindOf(lines[from - 1]) === 'item') from--
      }
      if (kindOf(lines[from]) === 'item') {
        // A list item with its continuation lines and nested items.
        var base = indentOf(lines[from])
        to = Math.max(to, from)
        while (to < n - 1) {
          var next = lines[to + 1]
          var k = kindOf(next)
          if (k === 'text' || (k === 'item' && indentOf(next) > base)) to++
          else break
        }
        return [from, to]
      }
      while (to < n - 1 && kindOf(lines[to + 1]) === 'text') to++
      return [from, to]
    }

    // ---------------------------------------------------------------- styles

    var BASE_CSS = [
      // Chrome: collapse the sidebar on wide screens, quiet the bars everywhere.
      // On phones the sidebar is the note list, so it is left alone.
      '@media (min-width: 721px) and (min-height: 561px), (min-width: 721px) and (pointer: fine) {',
      'html .blinknote-shell .blinknote-sidebar{width:0 !important;border-right-color:transparent !important}',
      'html .blinknote-shell .blinknote-sidebar-resizer{display:none !important}',
      // Searching or browsing notes (sidebar has focus) brings it back until you return to the editor.
      'html .blinknote-shell.blinknote-sidebar-open .blinknote-sidebar:focus-within{width:var(--blinknote-rail) !important;border-right-color:var(--blinknote-border) !important}',
      '}',
      'html .blinknote-shell .blinknote-topbar,html .blinknote-shell .blinknote-statusbar,html .blinknote-shell .blinknote-contents{opacity:0;transition:opacity var(--blinknote-dur-slow) ease}',
      'html .blinknote-shell .blinknote-topbar:hover,html .blinknote-shell .blinknote-topbar:focus-within,html .blinknote-shell .blinknote-statusbar:hover,html .blinknote-shell .blinknote-statusbar:focus-within,html .blinknote-shell .blinknote-contents:hover,html .blinknote-shell .blinknote-contents:focus-within{opacity:1 !important}',
      // Touch screens cannot hover, so the bars stay faint but visible and tappable.
      '@media (hover: none), (pointer: coarse) {',
      'html .blinknote-shell .blinknote-topbar,html .blinknote-shell .blinknote-statusbar,html .blinknote-shell .blinknote-contents{opacity:0.45}',
      '}',
    ].join('\n')

    var DIM_CSS = [
      '.blinknote-host:focus-within .blinknote-content > .blinknote-line,',
      '.blinknote-host:focus-within .blinknote-content > .blinknote-table-wrap{opacity:0.28;transition:opacity var(--blinknote-dur-base) ease}',
      '@media (prefers-reduced-motion: reduce) {',
      '.blinknote-host .blinknote-content > .blinknote-line,.blinknote-host .blinknote-content > .blinknote-table-wrap{transition:none !important}',
      '}',
    ].join('\n')

    ctx.addStyle([
      '.bnfocus-toggle{appearance:none;-webkit-appearance:none;display:inline-flex;align-items:center;gap:6px;height:22px;margin:0 10px 0 0;padding:0 8px;border:0;border-radius:var(--blinknote-radius-pill);background:transparent;color:var(--blinknote-text-muted);font-family:var(--blinknote-font-ui);font-size:12px;font-weight:400;cursor:pointer;-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none;transition:background-color var(--blinknote-dur-fast) ease,color var(--blinknote-dur-fast) ease}',
      '.bnfocus-toggle:hover{background:var(--blinknote-item-hover);color:var(--blinknote-text)}',
      '.bnfocus-toggle:focus-visible{outline:2px solid var(--blinknote-accent);outline-offset:1px}',
      '.bnfocus-ring{width:8px;height:8px;box-sizing:border-box;border:1.5px solid currentColor;border-radius:var(--blinknote-radius-pill);flex-shrink:0}',
      '.bnfocus-toggle[aria-pressed="true"]{color:var(--blinknote-accent)}',
      '.bnfocus-toggle[aria-pressed="true"] .bnfocus-ring{background:currentColor}',
      '@media (max-width: 720px), (pointer: coarse) {',
      '.bnfocus-toggle{min-height:48px;height:auto;margin:0;padding:0 12px}',
      '}',
    ].join('\n'))

    var chromeOff = null
    var dimOff = null
    var litOff = null
    var litKey = ''

    var clearLit = function () {
      if (litOff) litOff()
      litOff = null
      litKey = ''
    }

    var lastLine = -1
    var lastText = null
    var lastRange = null

    var lightUp = function (force) {
      if (!enabled || dim === 'off') { clearLit(); return }
      var cursor
      try { cursor = ctx.editor.getCursor() } catch (e) { cursor = null }
      var line = cursor && typeof cursor.line === 'number' ? cursor.line : 0
      var text = ''
      try { text = String(ctx.editor.getText() || '') } catch (e) { text = '' }
      if (!force && line === lastLine && text === lastText && lastRange) return
      lastLine = line
      lastText = text
      var range = blockAround(text.split('\n'), line, dim)
      lastRange = range
      var key = range[0] + ':' + range[1]
      if (key === litKey && litOff) return
      var from = range[0]
      var to = Math.min(range[1], range[0] + MAX_LIT_LINES - 1)
      var selectors = []
      for (var l = from; l <= to; l++) {
        selectors.push('.blinknote-host .blinknote-content > .blinknote-line[data-line="' + l + '"]')
        selectors.push('.blinknote-host .blinknote-content > .blinknote-table-wrap[data-table-start="' + l + '"]')
      }
      var css = selectors.join(',\n') + '{opacity:1}'
      // Add the new rule before removing the old one so nothing flickers.
      var previous = litOff
      litOff = ctx.addStyle(css)
      litKey = key
      if (previous) previous()
    }

    // ---------------------------------------------------------------- typewriter scrolling

    var coarse = function () {
      try { return !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches) } catch (e) { return false }
    }
    var lastPointer = 0
    var onPointer = function () { lastPointer = Date.now() }
    document.addEventListener('mousedown', onPointer, true)
    document.addEventListener('mouseup', onPointer, true)
    document.addEventListener('touchstart', onPointer, true)
    ctx.onDispose(function () {
      document.removeEventListener('mousedown', onPointer, true)
      document.removeEventListener('mouseup', onPointer, true)
      document.removeEventListener('touchstart', onPointer, true)
    })

    var scrollParent = function (node) {
      var cur = node && node.parentElement
      while (cur && cur !== document.body) {
        if (cur.classList && cur.classList.contains('blinknote-canvas-scroll')) return cur
        var style = window.getComputedStyle ? window.getComputedStyle(cur) : null
        if (style && /(auto|scroll)/.test(style.overflowY) && cur.scrollHeight > cur.clientHeight) return cur
        cur = cur.parentElement
      }
      return null
    }

    var frame = typeof window.requestAnimationFrame === 'function'
      ? function (fn) { return window.requestAnimationFrame(fn) }
      : function (fn) { return window.setTimeout(fn, 16) }
    var cancelFrame = typeof window.cancelAnimationFrame === 'function'
      ? function (id) { window.cancelAnimationFrame(id) }
      : function (id) { window.clearTimeout(id) }
    var pendingFrame = 0
    ctx.onDispose(function () {
      if (pendingFrame) cancelFrame(pendingFrame)
      pendingFrame = 0
    })

    var centerCaret = function () {
      pendingFrame = 0
      if (!enabled || !typewriter || coarse()) return
      var caret = document.querySelector('.blinknote-host .blinknote-caret')
      if (!caret || caret.hidden) return
      var host = caret.closest ? caret.closest('.blinknote-host') : null
      if (!host || !host.contains(document.activeElement)) return
      var scroller = scrollParent(host)
      if (!scroller) return
      var box = scroller.getBoundingClientRect()
      var rect = caret.getBoundingClientRect()
      if (!box.height || !rect.height) return
      var target = box.top + box.height * 0.45
      var delta = Math.round(rect.top + rect.height / 2 - target)
      if (Math.abs(delta) > 4) scroller.scrollTop += delta
    }

    // The editor renders on the next frame; measure after it has painted.
    var scheduleCenter = function () {
      if (!enabled || !typewriter || coarse()) return
      if (Date.now() - lastPointer < 500) return
      if (pendingFrame) cancelFrame(pendingFrame)
      pendingFrame = frame(function () {
        pendingFrame = frame(centerCaret)
      })
    }

    // ---------------------------------------------------------------- on / off

    var applyDim = function () {
      if (enabled && dim !== 'off') {
        if (!dimOff) dimOff = ctx.addStyle(DIM_CSS)
        lightUp(true)
      } else {
        if (dimOff) dimOff()
        dimOff = null
        clearLit()
      }
    }

    var statusBtn = document.createElement('button')
    statusBtn.type = 'button'
    statusBtn.className = 'bnfocus-toggle'
    var ring = document.createElement('span')
    ring.className = 'bnfocus-ring'
    ring.setAttribute('aria-hidden', 'true')
    var label = document.createElement('span')
    label.textContent = 'Focus'
    statusBtn.append(ring, label)

    var renderButton = function () {
      statusBtn.setAttribute('aria-pressed', enabled ? 'true' : 'false')
      var title = (enabled ? 'Leave focus mode' : 'Enter focus mode') + ' (' + KEYS + ')'
      statusBtn.title = title
      statusBtn.setAttribute('aria-label', enabled ? 'Focus mode on' : 'Focus mode off')
    }

    var apply = function () {
      if (enabled) {
        if (!chromeOff) chromeOff = ctx.addStyle(BASE_CSS)
      } else {
        if (chromeOff) chromeOff()
        chromeOff = null
      }
      applyDim()
      renderButton()
    }

    var setEnabled = function (on, announce) {
      if (on === enabled) return
      enabled = on
      write('on', on ? '1' : '0')
      apply()
      if (on) scheduleCenter()
      if (announce) ctx.toast(on ? 'Focus mode on. ' + KEYS + ' to leave.' : 'Focus mode off')
    }
    var toggle = function () { setEnabled(!enabled, true) }

    var setDim = function (mode) {
      dim = mode
      write('dim', mode)
      applyDim()
      ctx.toast(mode === 'off' ? 'Focus mode: dimming off' : 'Focus mode: highlighting the current ' + mode)
    }
    var setTypewriter = function (on) {
      typewriter = on
      write('typewriter', on ? '1' : '0')
      if (on) scheduleCenter()
      ctx.toast(on ? 'Typewriter scrolling on' : 'Typewriter scrolling off')
    }

    statusBtn.addEventListener('click', function () {
      setEnabled(!enabled, false)
      // Hand the caret back so writing can continue straight away (not on
      // touch screens, where that would pop up the keyboard uninvited).
      if (enabled && !coarse()) {
        try { ctx.editor.focus() } catch (e) { /* ignore */ }
      }
    })
    ctx.registerStatusItem(statusBtn)
    ctx.registerShortcut(SHORTCUT, toggle)

    ctx.onSelectionChange(function () {
      if (!enabled) return
      lightUp(false)
      scheduleCenter()
    })
    ctx.onNoteOpen(function () {
      lastLine = -1
      lastText = null
      if (enabled) lightUp(true)
    })
    ctx.onNoteChange(function () {
      if (enabled) lightUp(false)
    })

    ctx.registerActions(function () {
      var items = [{
        icon: enabled ? 'reveal' : 'conceal',
        title: enabled ? 'Leave focus mode' : 'Enter focus mode',
        meta: KEYS,
        keywords: 'focus zen distraction free writing dim hide chrome',
        run: toggle,
      }]
      DIM_MODES.forEach(function (mode) {
        if (mode === dim) return
        items.push({
          icon: 'contents',
          title: mode === 'off' ? 'Focus mode: stop dimming' : 'Focus mode: highlight current ' + mode,
          meta: 'Now: ' + DIM_LABELS[dim],
          keywords: 'focus dim highlight paragraph line sentence',
          run: function () { setDim(mode) },
        })
      })
      items.push({
        icon: 'chevronRight',
        title: typewriter ? 'Focus mode: turn off typewriter scrolling' : 'Focus mode: turn on typewriter scrolling',
        keywords: 'focus typewriter scroll center caret',
        run: function () { setTypewriter(!typewriter) },
      })
      return items
    })

    ctx.onDispose(function () {
      // Styles are removed by the host; reset local handles for clarity.
      chromeOff = null
      dimOff = null
      litOff = null
    })

    apply()
  },
}
