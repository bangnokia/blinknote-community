// Linked mentions for Blink Note.
// A collapsible panel below the editor listing the notes that link to the open
// note with [[wiki links]], each with the line that mentions it.

const ID = 'community.linked-mentions'
const VAULT_DEBOUNCE_MS = 700
const PAGE = 25
const MOBILE_QUERY = '(max-width: 720px), (pointer: coarse) and (max-height: 560px)'

const CSS = `
.blm-panel {
  flex-shrink: 0;
  box-sizing: border-box;
  padding: 0 56px;
  border-top: 1px solid var(--blinknote-border-soft);
  background: var(--blinknote-bg);
  font-family: var(--blinknote-font-ui);
  color: var(--blinknote-text-secondary);
  transition: opacity var(--blinknote-dur-slow, 240ms) ease;
}
.blm-panel[hidden] {
  display: none;
}
.blinknote-typing .blm-panel {
  opacity: 0.45;
}
.blinknote-typing .blm-panel:hover,
.blinknote-typing .blm-panel:focus-within {
  opacity: 1;
}
.blm-inner {
  max-width: var(--blinknote-content-width, 680px);
  margin: 0 auto;
}
.blm-header {
  appearance: none;
  -webkit-appearance: none;
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 36px;
  margin: 0;
  padding: 0 4px;
  border: 0;
  border-radius: var(--blinknote-radius-xs);
  background: transparent;
  color: var(--blinknote-text-muted);
  font-family: inherit;
  font-size: 12px;
  font-weight: 500;
  text-align: left;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.blm-header:hover {
  color: var(--blinknote-text);
}
.blm-header:focus-visible,
.blm-entry:focus-visible,
.blm-more:focus-visible {
  outline: 2px solid var(--blinknote-accent);
  outline-offset: -2px;
}
.blm-chevron {
  display: inline-block;
  width: 12px;
  font-size: 14px;
  line-height: 1;
  text-align: center;
  transform: rotate(90deg);
  transition: transform var(--blinknote-dur-fast, 120ms) ease;
}
.blm-header[aria-expanded='false'] .blm-chevron {
  transform: none;
}
.blm-label {
  flex: 1;
}
.blm-count {
  min-width: 20px;
  padding: 1px 7px;
  border-radius: var(--blinknote-radius-pill);
  background: var(--blinknote-surface-subtle);
  color: var(--blinknote-text-secondary);
  font-size: 11px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  text-align: center;
}
.blm-body {
  max-height: 32vh;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
  padding: 0 0 10px;
}
.blm-body[hidden] {
  display: none;
}
.blm-list {
  margin: 0;
  padding: 0;
  list-style: none;
}
.blm-group {
  margin: 0 0 4px;
  padding: 0;
}
.blm-entry {
  appearance: none;
  -webkit-appearance: none;
  display: block;
  box-sizing: border-box;
  width: 100%;
  min-height: 40px;
  margin: 0;
  padding: 6px 8px;
  border: 0;
  border-radius: var(--blinknote-radius-sm);
  background: transparent;
  color: inherit;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.blm-entry:hover {
  background: var(--blinknote-item-hover);
}
.blm-entry:active {
  background: var(--blinknote-item-active);
}
.blm-title {
  display: block;
  overflow: hidden;
  color: var(--blinknote-text);
  font-size: 14px;
  font-weight: 500;
  line-height: 20px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.blm-meta {
  margin-left: 6px;
  color: var(--blinknote-text-faint);
  font-size: 11px;
  font-weight: 400;
}
.blm-excerpt {
  display: block;
  margin: 2px 0 0;
  color: var(--blinknote-text-secondary);
  font-size: 12px;
  font-weight: 400;
  line-height: 18px;
  overflow-wrap: anywhere;
  word-break: break-word;
}
.blm-entry.blm-sub {
  padding-top: 2px;
}
.blm-link {
  padding: 0 2px;
  border-radius: var(--blinknote-radius-xs);
  background: var(--blinknote-accent-soft);
  color: var(--blinknote-text);
  font-weight: 600;
}
.blm-more {
  appearance: none;
  -webkit-appearance: none;
  min-height: 36px;
  margin: 2px 0 0;
  padding: 0 8px;
  border: 0;
  border-radius: var(--blinknote-radius-sm);
  background: transparent;
  color: var(--blinknote-text-muted);
  font-family: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
}
.blm-more:hover {
  color: var(--blinknote-text);
  background: var(--blinknote-item-hover);
}
@media (max-width: 720px), (pointer: coarse) and (max-height: 560px) {
  .blm-panel {
    padding: 0 14px;
  }
  .blm-header {
    min-height: 44px;
  }
  .blm-entry {
    min-height: 44px;
  }
  .blm-more {
    min-height: 44px;
  }
  .blm-body {
    max-height: 36vh;
  }
  /* While typing on a phone the keyboard owns the space, as with the statusbar. */
  .blm-panel[data-editing='true'] {
    display: none;
  }
}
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
  description: 'Shows the notes that link to the open note below the editor, with the line that mentions it.',
  version: '1.0.0',
  apiVersion: 1,

  activate(ctx) {
    ctx.addStyle(CSS)

    let collapsed = ctx.storage.get('collapsed') === '1'
    let disposed = false
    ctx.onDispose(() => {
      disposed = true
    })

    // ---- DOM ---------------------------------------------------------------

    const panel = document.createElement('section')
    panel.className = 'blm-panel'
    panel.hidden = true
    panel.setAttribute('aria-label', 'Linked mentions')
    const inner = document.createElement('div')
    inner.className = 'blm-inner'
    const header = document.createElement('button')
    header.type = 'button'
    header.className = 'blm-header'
    header.id = 'blm-header'
    header.setAttribute('aria-controls', 'blm-body')
    const chevron = document.createElement('span')
    chevron.className = 'blm-chevron'
    chevron.setAttribute('aria-hidden', 'true')
    chevron.textContent = '\u203a'
    const label = document.createElement('span')
    label.className = 'blm-label'
    label.textContent = 'Linked mentions'
    const count = document.createElement('span')
    count.className = 'blm-count'
    header.append(chevron, label, count)
    const body = document.createElement('div')
    body.className = 'blm-body'
    body.id = 'blm-body'
    const list = document.createElement('ul')
    list.className = 'blm-list'
    body.append(list)
    inner.append(header, body)
    panel.append(inner)
    ctx.registerEditorBanner('bottom', panel)

    const applyCollapsed = () => {
      header.setAttribute('aria-expanded', String(!collapsed))
      body.hidden = collapsed
    }
    applyCollapsed()
    header.addEventListener('click', () => {
      collapsed = !collapsed
      if (collapsed) ctx.storage.set('collapsed', '1')
      else ctx.storage.remove('collapsed')
      applyCollapsed()
      if (!collapsed) renderList()
    })

    // Hide on phones while the editor has focus (the statusbar does the same).
    const isMobile = () => {
      try {
        return !!(window.matchMedia && window.matchMedia(MOBILE_QUERY).matches)
      } catch (e) {
        return false
      }
    }
    const syncEditing = () => {
      const active = document.activeElement
      const editing = !!(active && active.closest && active.closest('.blinknote-host'))
      if (editing && isMobile()) panel.setAttribute('data-editing', 'true')
      else panel.removeAttribute('data-editing')
    }
    const onFocusChange = () => {
      // focusout fires before the next element takes focus.
      ctx.setTimeout(syncEditing, 0)
    }
    document.addEventListener('focusin', onFocusChange)
    document.addEventListener('focusout', onFocusChange)
    ctx.onDispose(() => {
      document.removeEventListener('focusin', onFocusChange)
      document.removeEventListener('focusout', onFocusChange)
    })

    // ---- State -------------------------------------------------------------

    let noteId = ''
    let noteTitle = ''
    let groups = [] // [{ noteId, title, refs: BacklinkRef[] }]
    let sourceIds = new Set()
    let shown = PAGE
    let seq = 0
    let pending = new Set() // note ids changed since the last vault check
    let timer = null
    let checking = 0

    const summaries = () => ctx.vault.listNotes() || []
    const titleOf = (id) => {
      const notes = summaries()
      for (let i = 0; i < notes.length; i++) if (notes[i].id === id) return notes[i].title || ''
      return ''
    }

    const open = (ref) => {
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
      b.addEventListener('click', () => open(ref))
      return b
    }

    function renderList() {
      list.textContent = ''
      if (collapsed) return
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
          // Keep keyboard users in place: focus the first newly shown note.
          const groupEls = list.querySelectorAll('.blm-group')
          const target = groupEls[first] && groupEls[first].querySelector('.blm-entry')
          if (target) target.focus()
        })
        li.append(more)
        list.append(li)
      }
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
      // Most recently edited sources first, as they are most likely to be relevant.
      const updated = new Map()
      const notes = summaries()
      for (let i = 0; i < notes.length; i++) updated.set(notes[i].id, notes[i].updatedAt || 0)
      groups = Array.from(byNote.values())
      groups.sort((a, b) => (updated.get(b.noteId) || 0) - (updated.get(a.noteId) || 0))
      for (let i = 0; i < groups.length; i++) groups[i].refs.sort((a, b) => a.line - b.line)
      sourceIds = new Set(byNote.keys())
      if (!groups.length) {
        panel.hidden = true
        list.textContent = ''
        return
      }
      const total = refs.length
      count.textContent = String(groups.length)
      header.setAttribute('aria-label', 'Linked mentions, ' + groups.length + (groups.length === 1 ? ' note' : ' notes') +
        (total !== groups.length ? ', ' + total + ' mentions' : ''))
      header.title = total === 1 ? '1 mention' : total + ' mentions in ' + groups.length + (groups.length === 1 ? ' note' : ' notes')
      panel.hidden = false
      renderList()
    }

    const clear = () => {
      groups = []
      sourceIds = new Set()
      panel.hidden = true
      list.textContent = ''
    }

    // Each request carries a sequence number; a slower answer for a note the user
    // already left is dropped.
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
        // Never show another note's mentions while the new ones load.
        clear()
        pending.clear()
      }
      noteTitle = titleOf(id)
      refresh()
    }

    ctx.onNoteOpen((id) => show(id || ctx.vault.getActiveNoteId()))

    // ---- Vault changes (debounced, and only when relevant) -----------------

    // Does this note's content link to the open note? Same matching as the host,
    // on one note only, so the full getBacklinks scan runs only when it will matter.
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
      // The open note itself only matters if its title changed.
      const ownTitle = titleOf(forNote)
      if (ids.indexOf(forNote) >= 0 && ownTitle && ownTitle !== noteTitle) {
        noteTitle = ownTitle
        refresh()
        return
      }
      const others = ids.filter((id) => id !== forNote)
      // A known source changed or vanished: its mention may be gone or edited.
      for (let i = 0; i < others.length; i++) {
        if (sourceIds.has(others[i])) {
          refresh()
          return
        }
      }
      if (!others.length) return
      // Otherwise read the changed notes and refresh only if one now mentions us.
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
      // Deleting a note that never linked here changes nothing.
      if (event.type === 'delete' && !sourceIds.has(event.noteId)) return
      // Saves of the open note happen while typing; they only matter on a rename.
      if (event.noteId === noteId && titleOf(noteId) === noteTitle) return
      pending.add(event.noteId)
      if (timer) timer()
      timer = ctx.setTimeout(flush, VAULT_DEBOUNCE_MS)
    })

    // Plugins can load after the first note opened, so start with the current one.
    show(ctx.vault.getActiveNoteId())
  },
}
