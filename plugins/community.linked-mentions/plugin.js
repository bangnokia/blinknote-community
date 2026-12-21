// Linked Mentions 2.0 for Blink Note.
// A quiet status-bar pill that opens a viewport-safe popover listing every note
// linking to the active note via [[wiki links]], with highlighted context lines.

const ID = 'community.linked-mentions'
const VAULT_DEBOUNCE_MS = 700
const PAGE = 25
const SVG_NS = 'http://www.w3.org/2000/svg'

const ICONS = {
  backlink: ['M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71', 'M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71'],
  close: ['M18 6L6 18', 'M6 6l12 12'],
}

function svgIcon(name, size) {
  const s = document.createElementNS(SVG_NS, 'svg')
  s.setAttribute('viewBox', '0 0 24 24')
  s.setAttribute('width', String(size || 14))
  s.setAttribute('height', String(size || 14))
  s.setAttribute('fill', 'none')
  s.setAttribute('stroke', 'currentColor')
  s.setAttribute('stroke-width', '1.85')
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

const CSS = `
.blm-pill{display:inline-flex;align-items:center;gap:5px;height:22px;margin-right:8px;padding:0 7px;border:0;border-radius:var(--blinknote-radius-pill);background:transparent;color:var(--blinknote-text-muted);font-family:var(--blinknote-font-ui);font-size:var(--blinknote-text-sm,12px);font-weight:500;font-variant-numeric:tabular-nums;white-space:nowrap;cursor:pointer;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;transition:background-color var(--blinknote-dur-fast,120ms) ease,color var(--blinknote-dur-fast,120ms) ease}
.blm-pill[hidden]{display:none}
.blm-pill:hover,.blm-pill[aria-expanded='true']{background:var(--blinknote-item-hover);color:var(--blinknote-text)}
.blm-pill:focus-visible{outline:2px solid var(--blinknote-accent);outline-offset:1px}
.blm-pill svg{flex-shrink:0;opacity:0.85}
.blm-pop{position:fixed;z-index:var(--blinknote-z-floating,40);display:flex;flex-direction:column;width:min(380px,calc(100vw - 16px));max-height:min(440px,calc(100vh - 72px));border:1px solid var(--blinknote-border);border-radius:var(--blinknote-radius-lg);background:var(--blinknote-surface-elevated);box-shadow:var(--blinknote-shadow-md);font-family:var(--blinknote-font-ui);color:var(--blinknote-text);overflow:hidden;box-sizing:border-box}
.blm-pop *,.blm-pop *::before,.blm-pop *::after{box-sizing:border-box}
:where(.blm-pop button){appearance:none;-webkit-appearance:none;margin:0;border:0;background:transparent;color:inherit;font-family:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}
.blm-pop button:focus-visible{outline:2px solid var(--blinknote-accent);outline-offset:-2px}
.blm-head{display:flex;align-items:center;gap:8px;padding:10px 10px 10px 14px;border-bottom:1px solid var(--blinknote-border-soft);flex-shrink:0}
.blm-head-title{font-size:13px;font-weight:600;color:var(--blinknote-text)}
.blm-head-count{min-width:20px;padding:1px 7px;border-radius:var(--blinknote-radius-pill);background:var(--blinknote-surface-subtle);color:var(--blinknote-text-muted);font-size:11px;font-weight:500;line-height:16px;font-variant-numeric:tabular-nums;text-align:center}
.blm-head-spacer{flex:1}
.blm-close{display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;padding:0;border-radius:var(--blinknote-radius-sm);color:var(--blinknote-text-muted);transition:background-color var(--blinknote-dur-fast,120ms) ease,color var(--blinknote-dur-fast,120ms) ease}
.blm-close:hover{background:var(--blinknote-item-hover);color:var(--blinknote-text)}
.blm-body{flex:1 1 auto;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;padding:6px}
.blm-list{margin:0;padding:0;list-style:none}
.blm-group{margin:0 0 2px;padding:0}
.blm-group+.blm-group{padding-top:2px;border-top:1px solid var(--blinknote-border-soft)}
.blm-entry{display:block;width:100%;min-height:40px;padding:7px 8px;border-radius:var(--blinknote-radius-sm);text-align:left;transition:background-color var(--blinknote-dur-fast,120ms) ease}
.blm-entry:hover{background:var(--blinknote-item-hover)}
.blm-entry:active{background:var(--blinknote-item-active)}
.blm-title{display:block;overflow:hidden;color:var(--blinknote-text);font-size:14px;font-weight:500;line-height:20px;text-overflow:ellipsis;white-space:nowrap}
.blm-meta{margin-left:6px;color:var(--blinknote-text-faint);font-size:11px;font-weight:400}
.blm-excerpt{display:block;margin-top:2px;color:var(--blinknote-text-secondary);font-size:12px;font-weight:400;line-height:18px;overflow-wrap:anywhere;word-break:break-word}
.blm-entry.blm-sub{min-height:32px;padding-top:4px;padding-bottom:5px}
.blm-link{padding:0 3px;border-radius:var(--blinknote-radius-xs);background:var(--blinknote-accent-soft);color:var(--blinknote-accent);font-weight:600}
.blm-more{display:inline-flex;align-items:center;min-height:34px;margin-top:4px;padding:0 10px;border-radius:var(--blinknote-radius-sm);color:var(--blinknote-text-muted);font-size:12px;font-weight:500}
.blm-more:hover{color:var(--blinknote-text);background:var(--blinknote-item-hover)}
@media (max-width:480px){.blm-pill-word{display:none}}
@media (hover:none),(pointer:coarse){.blm-entry{min-height:44px}.blm-more{min-height:44px}.blm-close{width:32px;height:32px}}
`

const norm = (s) => String(s || '').trim().toLowerCase()

// The link target the way the host matches it: before "|" and "#", trimmed,
// lowercased, without a trailing ".md".
const linkTarget = (inner) => norm(inner.split('|', 1)[0].split('#', 1)[0]).replace(/\.md$/, '')

// Splits an excerpt into plain text and [[links]], flagging links that point at the target.
function excerptParts(excerpt, title, id) {
  const parts = []
  const pattern = /\[\[([^[\]\n]+)\]\]/g
  const wantTitle = norm(title)
  const wantId = norm(id)
  let last = 0
  let match
  let found = false
  while ((match = pattern.exec(excerpt)) !== null) {
    const target = linkTarget(match[1])
    const hit = !!target && (target === wantTitle || target === wantId)
    if (match.index > last) parts.push({ text: excerpt.slice(last, match.index), hit: false })
    parts.push({ text: match[0], hit })
    if (hit) found = true
    last = match.index + match[0].length
  }
  if (last < excerpt.length) parts.push({ text: excerpt.slice(last), hit: false })
  // Title unknown or changed since: emphasise every link rather than none.
  if (!found) for (let i = 0; i < parts.length; i++) if (parts[i].text.indexOf('[[') === 0) parts[i].hit = true
  return parts
}

export default {
  kind: 'plugin',
  id: ID,
  name: 'Linked Mentions',
  description: 'Shows a quiet status-bar pill and popover listing every note that links to the open note with [[wiki links]].',
  version: '2.0.0',
  apiVersion: 1,

  activate(ctx) {
    ctx.addStyle(CSS)

    let disposed = false
    let popOpen = false
    let noteId = ''
    let noteTitle = ''
    let groups = [] // [{ noteId, title, refs: BacklinkRef[] }]
    let totalRefs = 0
    let sourceIds = new Set()
    let shown = PAGE
    let seq = 0
    let pending = new Set()
    let timer = null
    let checking = 0

    // ---- Status-bar pill ---------------------------------------------------

    const pill = document.createElement('button')
    pill.type = 'button'
    pill.className = 'blm-pill'
    pill.hidden = true
    pill.setAttribute('aria-haspopup', 'dialog')
    pill.setAttribute('aria-expanded', 'false')
    const pillCount = document.createElement('span')
    const pillWord = document.createElement('span')
    pillWord.className = 'blm-pill-word'
    pill.append(svgIcon('backlink', 13), pillCount, pillWord)
    ctx.registerStatusItem(pill)

    // ---- Popover -----------------------------------------------------------

    const pop = document.createElement('section')
    pop.className = 'blm-pop'
    pop.setAttribute('role', 'dialog')
    pop.setAttribute('aria-label', 'Linked mentions')

    const head = document.createElement('div')
    head.className = 'blm-head'
    const headTitle = document.createElement('span')
    headTitle.className = 'blm-head-title'
    headTitle.textContent = 'Linked mentions'
    const headCount = document.createElement('span')
    headCount.className = 'blm-head-count'
    const spacer = document.createElement('span')
    spacer.className = 'blm-head-spacer'
    const closeBtn = document.createElement('button')
    closeBtn.type = 'button'
    closeBtn.className = 'blm-close'
    closeBtn.title = 'Close'
    closeBtn.setAttribute('aria-label', 'Close linked mentions')
    closeBtn.appendChild(svgIcon('close', 14))
    head.append(headTitle, headCount, spacer, closeBtn)

    const body = document.createElement('div')
    body.className = 'blm-body'
    const list = document.createElement('ul')
    list.className = 'blm-list'
    body.append(list)
    pop.append(head, body)

    const positionPopover = () => {
      if (!popOpen || !pop.isConnected) return
      const vw = window.innerWidth || document.documentElement.clientWidth || 0
      const vh = window.innerHeight || document.documentElement.clientHeight || 0
      const w = pop.offsetWidth || Math.min(380, vw - 16)
      const r = pill.isConnected && !pill.hidden ? pill.getBoundingClientRect() : null
      let left
      let bottom
      if (r && r.width > 0 && r.height > 0) {
        left = Math.round(r.left + r.width / 2 - w / 2)
        bottom = Math.max(8, Math.round(vh - r.top + 8))
      } else {
        left = Math.round((vw - w) / 2)
        bottom = 44
      }
      if (left + w > vw - 8) left = vw - 8 - w
      if (left < 8) left = 8
      pop.style.left = left + 'px'
      pop.style.bottom = bottom + 'px'
    }

    const onOutside = (e) => {
      if (!popOpen) return
      const t = e.target
      if (pop.contains(t) || pill.contains(t)) return
      closePop()
    }
    const onKey = (e) => {
      if (e.key === 'Escape' && popOpen) {
        e.preventDefault()
        e.stopPropagation()
        closePop()
        if (pill.isConnected && !pill.hidden) pill.focus()
      }
    }

    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(positionPopover) : null

    const closePop = () => {
      if (!popOpen) return
      popOpen = false
      pill.setAttribute('aria-expanded', 'false')
      if (ro) ro.disconnect()
      if (pop.parentNode) pop.parentNode.removeChild(pop)
      document.removeEventListener('pointerdown', onOutside, true)
      document.removeEventListener('keydown', onKey, true)
      window.removeEventListener('resize', positionPopover)
    }

    const openPop = () => {
      if (!groups.length) return
      if (popOpen) { positionPopover(); return }
      popOpen = true
      pill.setAttribute('aria-expanded', 'true')
      renderList()
      document.body.appendChild(pop)
      positionPopover()
      if (ro) ro.observe(pop)
      document.addEventListener('pointerdown', onOutside, true)
      document.addEventListener('keydown', onKey, true)
      window.addEventListener('resize', positionPopover)
      const first = list.querySelector('.blm-entry')
      if (first) first.focus()
    }

    pill.addEventListener('click', () => {
      if (popOpen) closePop()
      else openPop()
    })
    closeBtn.addEventListener('click', () => {
      closePop()
      if (pill.isConnected && !pill.hidden) pill.focus()
    })

    ctx.onDispose(() => {
      disposed = true
      closePop()
    })

    // Command palette action when mentions exist
    ctx.registerActions(() => {
      if (!groups.length) return []
      return [{
        icon: 'note',
        title: 'Show linked mentions',
        keywords: 'backlinks references incoming links',
        meta: groups.length + (groups.length === 1 ? ' note' : ' notes'),
        run: () => openPop(),
      }]
    })

    // ---- Rendering ---------------------------------------------------------

    const summaries = () => ctx.vault.listNotes() || []
    const titleOf = (id) => {
      const notes = summaries()
      for (let i = 0; i < notes.length; i++) if (notes[i].id === id) return notes[i].title || ''
      return ''
    }

    const openRef = (ref) => {
      closePop()
      Promise.resolve()
        .then(() => ctx.vault.openNote(ref.noteId, { line: ref.line, col: ref.col }))
        .catch(() => ctx.toast('Could not open ' + (ref.title || 'that note')))
    }

    const entry = (ref, withTitle, extra) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'blm-entry' + (withTitle ? '' : ' blm-sub')
      if (withTitle) {
        const t = document.createElement('span')
        t.className = 'blm-title'
        t.textContent = ref.title || 'Untitled'
        if (extra) {
          const m = document.createElement('span')
          m.className = 'blm-meta'
          m.textContent = extra
          t.append(m)
        }
        b.append(t)
      }
      const ex = document.createElement('span')
      ex.className = 'blm-excerpt'
      const parts = excerptParts(String(ref.excerpt || ''), noteTitle, noteId)
      for (let i = 0; i < parts.length; i++) {
        if (parts[i].hit) {
          const mark = document.createElement('mark')
          mark.className = 'blm-link'
          mark.textContent = parts[i].text
          ex.append(mark)
        } else {
          ex.append(document.createTextNode(parts[i].text))
        }
      }
      b.append(ex)
      b.setAttribute('aria-label', (ref.title || 'Untitled') + ', line ' + (ref.line + 1) + ': ' + String(ref.excerpt || ''))
      b.addEventListener('click', () => openRef(ref))
      return b
    }

    function renderList() {
      list.textContent = ''
      headCount.textContent = String(groups.length)
      const limit = Math.min(groups.length, shown)
      for (let g = 0; g < limit; g++) {
        const group = groups[g]
        const li = document.createElement('li')
        li.className = 'blm-group'
        const n = group.refs.length
        for (let r = 0; r < n; r++) {
          li.append(entry(group.refs[r], r === 0, r === 0 && n > 1 ? n + ' mentions' : ''))
        }
        list.append(li)
      }
      if (groups.length > limit) {
        const li = document.createElement('li')
        const more = document.createElement('button')
        more.type = 'button'
        more.className = 'blm-more'
        more.textContent = 'Show ' + Math.min(PAGE, groups.length - limit) + ' more'
        more.addEventListener('click', () => {
          const first = shown
          shown += PAGE
          renderList()
          const groupEls = list.querySelectorAll('.blm-group')
          const target = groupEls[first] && groupEls[first].querySelector('.blm-entry')
          if (target) target.focus()
        })
        li.append(more)
        list.append(li)
      }
      if (popOpen) positionPopover()
    }

    const clear = () => {
      groups = []
      totalRefs = 0
      sourceIds = new Set()
      pill.hidden = true
      closePop()
      list.textContent = ''
    }

    const render = (refs) => {
      const byNote = new Map()
      for (let i = 0; i < refs.length; i++) {
        const ref = refs[i]
        if (!ref || typeof ref.noteId !== 'string' || ref.noteId === noteId) continue
        let group = byNote.get(ref.noteId)
        if (!group) {
          group = { noteId: ref.noteId, title: ref.title, refs: [] }
          byNote.set(ref.noteId, group)
        }
        group.refs.push(ref)
      }
      const updated = new Map()
      const notes = summaries()
      for (let i = 0; i < notes.length; i++) updated.set(notes[i].id, notes[i].updatedAt || 0)
      groups = Array.from(byNote.values())
      groups.sort((a, b) => (updated.get(b.noteId) || 0) - (updated.get(a.noteId) || 0))
      for (let i = 0; i < groups.length; i++) groups[i].refs.sort((a, b) => a.line - b.line)
      sourceIds = new Set(byNote.keys())
      totalRefs = refs.length
      if (!groups.length) {
        clear()
        return
      }
      pillCount.textContent = String(groups.length)
      pillWord.textContent = groups.length === 1 ? 'mention' : 'mentions'
      const summary = totalRefs === 1
        ? '1 linked mention'
        : totalRefs + ' mentions in ' + groups.length + (groups.length === 1 ? ' note' : ' notes')
      pill.title = summary
      pill.setAttribute('aria-label', summary)
      pill.hidden = false
      if (popOpen) renderList()
    }

    const refresh = () => {
      const id = ctx.vault.getActiveNoteId()
      const token = ++seq
      if (!id) {
        noteId = ''
        clear()
        return
      }
      Promise.resolve()
        .then(() => ctx.vault.getBacklinks(id))
        .then((refs) => {
          if (disposed || token !== seq || id !== ctx.vault.getActiveNoteId()) return
          render(Array.isArray(refs) ? refs : [])
        }, () => {
          if (disposed || token !== seq) return
          clear()
        })
    }

    const show = (id) => {
      if (id !== noteId) {
        noteId = id
        shown = PAGE
        clear()
        pending.clear()
      }
      noteTitle = titleOf(id)
      refresh()
    }

    ctx.onNoteOpen((id) => show(id || ctx.vault.getActiveNoteId()))

    // ---- Vault changes (debounced, and only when relevant) -----------------

    const linksHere = (content) => {
      if (typeof content !== 'string' || content.indexOf('[[') < 0) return false
      const wantTitle = norm(noteTitle)
      const wantId = norm(noteId)
      const pattern = /\[\[([^[\]\n]+)\]\]/g
      let match
      while ((match = pattern.exec(content)) !== null) {
        const target = linkTarget(match[1])
        if (target && (target === wantTitle || target === wantId)) return true
      }
      return false
    }

    const flush = () => {
      timer = null
      const ids = Array.from(pending)
      pending = new Set()
      const forNote = noteId
      const run = ++checking
      if (!forNote) return
      const ownTitle = titleOf(forNote)
      if (ids.indexOf(forNote) >= 0 && ownTitle && ownTitle !== noteTitle) {
        noteTitle = ownTitle
        refresh()
        return
      }
      const others = ids.filter((id) => id !== forNote)
      for (let i = 0; i < others.length; i++) {
        if (sourceIds.has(others[i])) {
          refresh()
          return
        }
      }
      if (!others.length) return
      let index = 0
      const next = () => {
        if (disposed || run !== checking || forNote !== noteId || index >= others.length) return
        const id = others[index++]
        Promise.resolve()
          .then(() => ctx.vault.readNote(id))
          .then((content) => {
            if (disposed || run !== checking || forNote !== noteId) return
            if (linksHere(content)) refresh()
            else next()
          }, next)
      }
      next()
    }

    ctx.onVaultChange((event) => {
      if (!event || !event.noteId || !noteId) return
      if (event.type === 'delete' && !sourceIds.has(event.noteId)) return
      if (event.noteId === noteId && titleOf(noteId) === noteTitle) return
      pending.add(event.noteId)
      if (timer) timer()
      timer = ctx.setTimeout(flush, VAULT_DEBOUNCE_MS)
    })

    show(ctx.vault.getActiveNoteId())
  },
}
