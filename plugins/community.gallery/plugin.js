// Gallery 1.1 for Blink Note.
// Renders a ```gallery block as an editorial horizontal strip of square-cropped
// photos aligned with the note's left margin and bleeding to the right edge of
// the canvas. Includes a Manage modal for drag-to-reorder, adding, and removing
// photos while keeping plain Markdown `![alt](src)` lines as the source of truth.

const ID = 'community.gallery'
const SVG_NS = 'http://www.w3.org/2000/svg'

const ICONS = {
  plus: ['M12 5v14', 'M5 12h14'],
  image: ['M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5z', 'M8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z', 'M21 15l-5-5L5 21'],
  manage: ['M4 6h16', 'M4 12h16', 'M4 18h10'],
  code: ['M16 18l6-6-6-6', 'M8 6l-6 6 6 6'],
  close: ['M18 6L6 18', 'M6 6l12 12'],
  left: ['M15 18l-6-6 6-6'],
  right: ['M9 18l6-6-6-6'],
}

function el(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

function svgIcon(name, size, stroke) {
  const s = document.createElementNS(SVG_NS, 'svg')
  s.setAttribute('viewBox', '0 0 24 24')
  s.setAttribute('width', String(size || 14))
  s.setAttribute('height', String(size || 14))
  s.setAttribute('fill', 'none')
  s.setAttribute('stroke', 'currentColor')
  s.setAttribute('stroke-width', String(stroke || 1.85))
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

// ---------------------------------------------------------------------------
// Parsing

const MD_IMG_RE = /!\[([^\]]*)\]\(\s*(?:<([^>\n]+)>|([^\s)]+))(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/g
const RAW_URL_RE = /^(https?:\/\/\S+|assets\/[a-zA-Z0-9._-]+|data:image\/\S+)$/i

function isAllowedSrc(src) {
  return /^(assets\/[a-zA-Z0-9._-]+|https?:\/\/|blob:|data:image\/)/i.test(src)
}

function parseGallery(source) {
  const lines = String(source || '').replace(/\r\n?/g, '\n').split('\n')
  const items = []
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim()
    if (!trimmed) continue
    MD_IMG_RE.lastIndex = 0
    let matched = false
    let m
    while ((m = MD_IMG_RE.exec(trimmed)) !== null) {
      const src = (m[2] || m[3] || '').trim()
      if (isAllowedSrc(src)) {
        items.push({ line: i, alt: (m[1] || '').trim(), src })
        matched = true
      }
    }
    if (!matched && RAW_URL_RE.test(trimmed)) {
      items.push({ line: i, alt: '', src: trimmed })
    }
  }
  return items
}

function findGalleryFence(noteText, expectedSource) {
  const eol = noteText.includes('\r\n') ? '\r\n' : '\n'
  const lines = noteText.split(/\r?\n/)
  const normExpected = String(expectedSource || '').replace(/\r\n?/g, '\n')
  for (let i = 0; i < lines.length; i++) {
    const m = /^([ \t]*)(`{3,}|~{3,})\s*gallery\s*$/i.exec(lines[i])
    if (!m) continue
    const ch = m[2][0]
    const len = m[2].length
    let end = -1
    for (let j = i + 1; j < lines.length; j++) {
      const close = /^([ \t]*)(`{3,}|~{3,})\s*$/.exec(lines[j])
      if (close && close[2][0] === ch && close[2].length >= len) {
        end = j
        break
      }
    }
    if (end < 0) continue
    const bodyLines = lines.slice(i + 1, end)
    if (bodyLines.join('\n') === normExpected) {
      return { eol, lines, fence: { start: i, end, bodyLines } }
    }
    i = end
  }
  return null
}

function cleanAltFromFilename(name) {
  if (!name) return ''
  return String(name).replace(/\.[^.]+$/, '').replace(/[[\]]/g, '').trim()
}

// ---------------------------------------------------------------------------
// Styles

const CSS = `
.blinknote-diagram:has(.bngal){max-width:none;overflow:visible}
.bngal{position:relative;box-sizing:border-box;font-family:var(--blinknote-font-ui);color:var(--blinknote-text);user-select:none;-webkit-user-select:none}
.bngal *,.bngal *::before,.bngal *::after{box-sizing:border-box}
:where(.bngal button){appearance:none;-webkit-appearance:none;margin:0;border:0;background:transparent;color:inherit;font-family:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}
.bngal button:focus-visible,.bngal [role="button"]:focus-visible,.bngal input:focus-visible{outline:2px solid var(--blinknote-accent);outline-offset:1px}
.bngal-head{display:flex;align-items:center;justify-content:flex-end;gap:6px;min-height:24px;margin-bottom:6px;opacity:0;transition:opacity var(--blinknote-dur-fast,120ms) ease}
.bngal:hover .bngal-head,.bngal:focus-within .bngal-head,.bngal.is-drag-over .bngal-head{opacity:1}
.bngal-act{display:inline-flex;align-items:center;gap:4px;height:24px;padding:0 6px;border-radius:var(--blinknote-radius-sm);color:var(--blinknote-text-muted);font-size:12px;font-weight:500;cursor:pointer;transition:background-color var(--blinknote-dur-fast,120ms) ease,color var(--blinknote-dur-fast,120ms) ease}
.bngal-act:hover{background:var(--blinknote-item-hover);color:var(--blinknote-text)}
.bngal-strip-wrap{position:relative}
.bngal-strip{display:flex;align-items:stretch;gap:12px;overflow-x:auto;overflow-y:hidden;padding:0 28px 8px 0;scroll-snap-type:x proximity;-webkit-overflow-scrolling:touch;overscroll-behavior-x:contain;scrollbar-width:thin}
.bngal.is-drag-over .bngal-strip{outline:2px dashed var(--blinknote-accent);outline-offset:4px;border-radius:var(--blinknote-radius-sm)}
.bngal-tile{position:relative;flex:0 0 264px;width:264px;aspect-ratio:1/1;scroll-snap-align:start;overflow:hidden;border-radius:2px;background:var(--blinknote-surface-subtle)}
.bngal-open{display:block;width:100%;height:100%;padding:0}
.bngal-img{display:block;width:100%;height:100%;object-fit:cover;transition:transform 220ms ease}
.bngal-tile:hover .bngal-img{transform:scale(1.015)}
.bngal-drop{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;width:100%;min-height:140px;padding:20px 16px;border:1px dashed var(--blinknote-border-strong);border-radius:var(--blinknote-radius-lg);background:var(--blinknote-surface);color:var(--blinknote-text-muted);text-align:center;transition:border-color var(--blinknote-dur-fast,120ms) ease,background-color var(--blinknote-dur-fast,120ms) ease}
.bngal-drop:hover,.bngal.is-drag-over .bngal-drop{border-color:var(--blinknote-accent);background:var(--blinknote-accent-soft);color:var(--blinknote-text)}
.bngal-drop-title{font-size:14px;font-weight:500;color:var(--blinknote-text)}
.bngal-drop-sub{font-size:12px;color:var(--blinknote-text-muted)}
.bngal-url-bar{display:flex;align-items:center;gap:6px;margin-top:8px}
.bngal-url-input{flex:1;min-width:0;padding:6px 10px;border:1px solid var(--blinknote-border-strong);border-radius:var(--blinknote-radius-md);background:var(--blinknote-surface-elevated);color:var(--blinknote-text);font-family:inherit;font-size:13px;line-height:1.4;user-select:text;-webkit-user-select:text}
.bngal-url-input::placeholder{color:var(--blinknote-text-faint)}
.bngal-btn-pri{height:28px;padding:0 12px;border-radius:var(--blinknote-radius-sm);background:var(--blinknote-accent);color:var(--blinknote-on-accent);font-size:12px;font-weight:500}
.bngal-btn-pri:hover{background:var(--blinknote-accent-hover)}
.bngal-btn-sec{height:28px;padding:0 10px;border-radius:var(--blinknote-radius-sm);color:var(--blinknote-text-muted);font-size:12px;font-weight:500}
.bngal-btn-sec:hover{background:var(--blinknote-item-hover);color:var(--blinknote-text)}
/* Lightbox */
.bngal-lb{position:fixed;inset:0;width:100vw;height:100vh;max-width:none;max-height:none;margin:0;padding:0;border:0;background:transparent;color:#fff;font-family:var(--blinknote-font-ui)}
.bngal-lb::backdrop{background:rgba(0,0,0,0.88)}
.bngal-lb[open]{display:flex;flex-direction:column;align-items:center;justify-content:center}
:where(.bngal-lb button){appearance:none;-webkit-appearance:none;margin:0;border:0;background:transparent;color:#fff;cursor:pointer;-webkit-tap-highlight-color:transparent}
.bngal-lb-stage{position:relative;display:flex;align-items:center;justify-content:center;width:100%;height:100%;padding:48px 56px 56px;box-sizing:border-box}
.bngal-lb-img{max-width:100%;max-height:100%;object-fit:contain;border-radius:2px;user-select:none;-webkit-user-select:none}
.bngal-lb-close{position:fixed;top:14px;right:16px;display:inline-flex;align-items:center;justify-content:center;width:36px;height:36px;border-radius:var(--blinknote-radius-pill);background:rgba(255,255,255,0.12)}
.bngal-lb-close:hover{background:rgba(255,255,255,0.22)}
.bngal-lb-nav{position:fixed;top:50%;transform:translateY(-50%);display:inline-flex;align-items:center;justify-content:center;width:40px;height:40px;border-radius:var(--blinknote-radius-pill);background:rgba(255,255,255,0.12)}
.bngal-lb-nav:hover{background:rgba(255,255,255,0.24)}
.bngal-lb-nav[hidden]{display:none}
.bngal-lb-prev{left:14px}
.bngal-lb-next{right:14px}
.bngal-lb-foot{position:fixed;left:16px;right:16px;bottom:14px;display:flex;align-items:center;justify-content:center;gap:10px;font-size:13px;color:rgba(255,255,255,0.82);pointer-events:none}
.bngal-lb-cap{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:72vw}
.bngal-lb-idx{font-variant-numeric:tabular-nums;color:rgba(255,255,255,0.58)}
/* Manage modal */
.bngal-mgr{width:min(560px,calc(100vw - 24px));max-height:min(620px,calc(100vh - 48px));padding:0;border:1px solid var(--blinknote-border);border-radius:var(--blinknote-radius-lg);background:var(--blinknote-surface-elevated);color:var(--blinknote-text);box-shadow:var(--blinknote-shadow-md);font-family:var(--blinknote-font-ui);overflow:hidden}
.bngal-mgr::backdrop{background:rgba(0,0,0,0.45)}
.bngal-mgr[open]{display:flex;flex-direction:column}
.bngal-mgr *,.bngal-mgr *::before,.bngal-mgr *::after{box-sizing:border-box}
:where(.bngal-mgr button){appearance:none;-webkit-appearance:none;margin:0;border:0;background:transparent;color:inherit;font-family:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}
.bngal-mgr button:focus-visible,.bngal-mgr input:focus-visible{outline:2px solid var(--blinknote-accent);outline-offset:1px}
.bngal-mgr-head{display:flex;align-items:center;gap:8px;padding:12px 14px;border-bottom:1px solid var(--blinknote-border-soft);flex-shrink:0}
.bngal-mgr-title{font-size:14px;font-weight:600;color:var(--blinknote-text)}
.bngal-mgr-count{font-size:12px;font-weight:500;color:var(--blinknote-text-faint);font-variant-numeric:tabular-nums}
.bngal-mgr-spacer{flex:1}
.bngal-mgr-body{flex:1 1 auto;min-height:0;overflow-y:auto;padding:14px;transition:background-color var(--blinknote-dur-fast,120ms) ease}
.bngal-mgr.is-drag-over .bngal-mgr-body{background:var(--blinknote-accent-soft)}
.bngal-mgr-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:10px}
.bngal-mgr-item{position:relative;aspect-ratio:1/1;border-radius:var(--blinknote-radius-sm);overflow:hidden;background:var(--blinknote-surface-subtle);cursor:grab;border:2px solid transparent;transition:opacity var(--blinknote-dur-fast,120ms) ease,border-color var(--blinknote-dur-fast,120ms) ease}
.bngal-mgr-item:active{cursor:grabbing}
.bngal-mgr-item.is-dragging{opacity:0.35}
.bngal-mgr-item.is-over{border-color:var(--blinknote-accent)}
.bngal-mgr-item img{display:block;width:100%;height:100%;object-fit:cover;pointer-events:none}
.bngal-mgr-idx{position:absolute;left:5px;bottom:5px;min-width:18px;padding:0 5px;height:18px;line-height:18px;text-align:center;border-radius:var(--blinknote-radius-pill);background:rgba(0,0,0,0.62);color:#fff;font-size:11px;font-weight:500;font-variant-numeric:tabular-nums}
.bngal-mgr-ctrl{position:absolute;top:5px;right:5px;display:flex;align-items:center;gap:3px;opacity:0;transition:opacity var(--blinknote-dur-fast,120ms) ease}
.bngal-mgr-item:hover .bngal-mgr-ctrl,.bngal-mgr-item:focus-within .bngal-mgr-ctrl{opacity:1}
.bngal-mgr-ic{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;padding:0;border-radius:var(--blinknote-radius-pill);background:rgba(0,0,0,0.62);color:#fff}
.bngal-mgr-ic:hover{background:rgba(0,0,0,0.85)}
.bngal-mgr-add{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;aspect-ratio:1/1;border:1px dashed var(--blinknote-border-strong);border-radius:var(--blinknote-radius-sm);color:var(--blinknote-text-muted);font-size:12px;font-weight:500;transition:border-color var(--blinknote-dur-fast,120ms) ease,color var(--blinknote-dur-fast,120ms) ease,background-color var(--blinknote-dur-fast,120ms) ease}
.bngal-mgr-add:hover{border-color:var(--blinknote-accent);color:var(--blinknote-text);background:var(--blinknote-item-hover)}
.bngal-mgr-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 14px;border-top:1px solid var(--blinknote-border-soft);flex-shrink:0}
.bngal-mgr-hint{font-size:12px;color:var(--blinknote-text-faint)}
.bngal-mgr-acts{display:flex;align-items:center;gap:6px}
@media (max-width:600px){.bngal-strip{gap:8px;padding-right:16px;scroll-snap-type:x mandatory}.bngal-tile{flex:0 0 74%;width:74%}.bngal-lb-stage{padding:48px 12px 52px}.bngal-lb-nav{width:34px;height:34px}.bngal-mgr-hint{display:none}}
@media (hover:none),(pointer:coarse){.bngal-head{opacity:1}.bngal-mgr-ctrl{opacity:1}.bngal-mgr-ic{width:26px;height:26px}}
`

export default {
  kind: 'plugin',
  id: ID,
  name: 'Gallery',
  description: 'Horizontal square-cropped photo strip from a ```gallery block with drag-to-reorder management and full-screen lightbox.',
  version: '1.1.1',
  apiVersion: 1,

  activate(ctx) {
    ctx.addStyle(CSS)

    const canWrite = typeof ctx.vault.writeNote === 'function'
    const canSaveAsset = typeof ctx.vault.saveAsset === 'function'
    const canResolveAsset = typeof ctx.vault.resolveAssetUrl === 'function'
    const urlCache = new Map()

    const resolveSrc = (src, img) => {
      if (/^(https?:\/\/|blob:|data:image\/)/i.test(src)) {
        img.src = src
        return
      }
      if (!canResolveAsset) return
      const cached = urlCache.get(src)
      if (cached) {
        img.src = cached
        return
      }
      img.dataset.bngalPending = src
      Promise.resolve()
        .then(() => ctx.vault.resolveAssetUrl(src))
        .then((url) => {
          if (!url) return
          urlCache.set(src, url)
          if (img.dataset.bngalPending === src) img.src = url
        })
        .catch(() => {})
    }

    const saveImageFiles = async (fileList) => {
      const files = Array.from(fileList || []).filter((f) => f && (!f.type || f.type.indexOf('image/') === 0))
      if (!files.length) return []
      if (!canSaveAsset) {
        ctx.toast('Update Blink Note to upload local photos, or paste an image URL.')
        return []
      }
      const entries = []
      for (let i = 0; i < files.length; i++) {
        try {
          const path = await ctx.vault.saveAsset(files[i], files[i].name)
          if (path) entries.push({ alt: cleanAltFromFilename(files[i].name), src: path })
        } catch (err) {
          ctx.toast('Could not save ' + (files[i].name || 'image'))
        }
      }
      return entries
    }

    // ---- Shared full-screen lightbox ---------------------------------------

    const lb = el('dialog', 'bngal-lb')
    lb.setAttribute('aria-label', 'Photo gallery preview')
    const lbStage = el('div', 'bngal-lb-stage')
    const lbImg = el('img', 'bngal-lb-img')
    lbStage.append(lbImg)
    const lbClose = el('button', 'bngal-lb-close')
    lbClose.type = 'button'
    lbClose.setAttribute('aria-label', 'Close preview')
    lbClose.append(svgIcon('close', 18, 2))
    const lbPrev = el('button', 'bngal-lb-nav bngal-lb-prev')
    lbPrev.type = 'button'
    lbPrev.setAttribute('aria-label', 'Previous photo')
    lbPrev.append(svgIcon('left', 20, 2))
    const lbNext = el('button', 'bngal-lb-nav bngal-lb-next')
    lbNext.type = 'button'
    lbNext.setAttribute('aria-label', 'Next photo')
    lbNext.append(svgIcon('right', 20, 2))
    const lbFoot = el('div', 'bngal-lb-foot')
    const lbCap = el('span', 'bngal-lb-cap')
    const lbIdx = el('span', 'bngal-lb-idx')
    lbFoot.append(lbCap, lbIdx)
    lb.append(lbStage, lbClose, lbPrev, lbNext, lbFoot)

    let lbItems = []
    let lbPos = 0
    let lbPushed = false
    let lbClosingPop = false
    const isMobile = () => typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 720px)').matches

    const showLbAt = (index) => {
      if (!lbItems.length) return
      lbPos = ((index % lbItems.length) + lbItems.length) % lbItems.length
      const item = lbItems[lbPos]
      lbImg.alt = item.alt || 'Photo'
      lbImg.removeAttribute('src')
      resolveSrc(item.src, lbImg)
      const cap = item.alt && item.alt.toLowerCase() !== 'image' ? item.alt : ''
      lbCap.textContent = cap
      lbIdx.textContent = lbItems.length > 1 ? (lbPos + 1) + ' / ' + lbItems.length : ''
      lbPrev.hidden = lbItems.length <= 1
      lbNext.hidden = lbItems.length <= 1
    }

    const closeLb = () => {
      if (!lb.open) return
      if (lbPushed) history.back()
      else lb.close()
    }

    const openLb = (items, index) => {
      if (!items.length) return
      lbItems = items
      if (!lb.isConnected) document.body.appendChild(lb)
      showLbAt(index)
      lbClosingPop = false
      if (isMobile() && !lb.open) {
        lbPushed = true
        history.pushState({ ...(history.state || {}), blinknoteGalleryLb: true }, '')
      }
      if (!lb.open && typeof lb.showModal === 'function') lb.showModal()
    }

    lbClose.addEventListener('click', (e) => { e.stopPropagation(); closeLb() })
    lbPrev.addEventListener('click', (e) => { e.stopPropagation(); showLbAt(lbPos - 1) })
    lbNext.addEventListener('click', (e) => { e.stopPropagation(); showLbAt(lbPos + 1) })
    lbStage.addEventListener('click', (e) => { if (e.target === lbStage) closeLb() })
    lb.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') { e.preventDefault(); showLbAt(lbPos - 1) }
      else if (e.key === 'ArrowRight') { e.preventDefault(); showLbAt(lbPos + 1) }
    })
    let touchX = 0
    lbStage.addEventListener('touchstart', (e) => { if (e.touches && e.touches.length === 1) touchX = e.touches[0].clientX }, { passive: true })
    lbStage.addEventListener('touchend', (e) => {
      if (!touchX || !e.changedTouches || !e.changedTouches.length) return
      const dx = e.changedTouches[0].clientX - touchX
      touchX = 0
      if (Math.abs(dx) > 48 && lbItems.length > 1) showLbAt(lbPos + (dx < 0 ? 1 : -1))
    }, { passive: true })
    lb.addEventListener('close', () => {
      lbImg.removeAttribute('src')
      if (lbPushed && !lbClosingPop) {
        lbPushed = false
        history.back()
      }
      lbClosingPop = false
    })
    const onPopState = () => {
      if (lb.open && lbPushed && !(history.state && history.state.blinknoteGalleryLb)) {
        lbPushed = false
        lbClosingPop = true
        lb.close()
      }
    }
    window.addEventListener('popstate', onPopState)

    // ---- Shared Manage Gallery modal ---------------------------------------

    const mgr = el('dialog', 'bngal-mgr')
    mgr.setAttribute('aria-label', 'Manage gallery')
    let mgrDraft = []
    let mgrOnSave = null
    let mgrDragIdx = -1

    const mgrFileInput = el('input')
    mgrFileInput.type = 'file'
    mgrFileInput.accept = 'image/*'
    mgrFileInput.multiple = true
    mgrFileInput.hidden = true

    const mgrHead = el('div', 'bngal-mgr-head')
    const mgrTitle = el('span', 'bngal-mgr-title', 'Manage gallery')
    const mgrCount = el('span', 'bngal-mgr-count')
    const mgrSpacer = el('span', 'bngal-mgr-spacer')
    const mgrClose = el('button', 'bngal-act')
    mgrClose.type = 'button'
    mgrClose.setAttribute('aria-label', 'Close')
    mgrClose.append(svgIcon('close', 14, 2))
    mgrHead.append(mgrTitle, mgrCount, mgrSpacer, mgrClose)

    const mgrBody = el('div', 'bngal-mgr-body')
    const mgrGrid = el('div', 'bngal-mgr-grid')
    const mgrUrlSlot = el('div')
    mgrBody.append(mgrGrid, mgrUrlSlot)

    const mgrFoot = el('div', 'bngal-mgr-foot')
    const mgrHint = el('span', 'bngal-mgr-hint', 'Drag photos to reorder · Drop files to add')
    const mgrActs = el('div', 'bngal-mgr-acts')
    const mgrCancel = el('button', 'bngal-btn-sec', 'Cancel')
    mgrCancel.type = 'button'
    const mgrSave = el('button', 'bngal-btn-pri', 'Done')
    mgrSave.type = 'button'
    mgrActs.append(mgrCancel, mgrSave)
    mgrFoot.append(mgrHint, mgrActs)

    mgr.append(mgrFileInput, mgrHead, mgrBody, mgrFoot)

    const renderMgrGrid = () => {
      mgrGrid.textContent = ''
      mgrCount.textContent = String(mgrDraft.length)
      mgrDraft.forEach((item, idx) => {
        const card = el('div', 'bngal-mgr-item')
        card.draggable = true
        const img = el('img')
        img.alt = item.alt || ''
        img.decoding = 'async'
        resolveSrc(item.src, img)
        card.append(img, el('span', 'bngal-mgr-idx', String(idx + 1)))

        const ctrl = el('div', 'bngal-mgr-ctrl')
        if (idx > 0) {
          const mvL = el('button', 'bngal-mgr-ic')
          mvL.type = 'button'
          mvL.title = 'Move left'
          mvL.setAttribute('aria-label', 'Move left')
          mvL.append(svgIcon('left', 12, 2.2))
          mvL.addEventListener('click', (e) => {
            e.stopPropagation()
            const tmp = mgrDraft[idx - 1]
            mgrDraft[idx - 1] = mgrDraft[idx]
            mgrDraft[idx] = tmp
            renderMgrGrid()
          })
          ctrl.append(mvL)
        }
        if (idx < mgrDraft.length - 1) {
          const mvR = el('button', 'bngal-mgr-ic')
          mvR.type = 'button'
          mvR.title = 'Move right'
          mvR.setAttribute('aria-label', 'Move right')
          mvR.append(svgIcon('right', 12, 2.2))
          mvR.addEventListener('click', (e) => {
            e.stopPropagation()
            const tmp = mgrDraft[idx + 1]
            mgrDraft[idx + 1] = mgrDraft[idx]
            mgrDraft[idx] = tmp
            renderMgrGrid()
          })
          ctrl.append(mvR)
        }
        const rm = el('button', 'bngal-mgr-ic')
        rm.type = 'button'
        rm.title = 'Remove'
        rm.setAttribute('aria-label', 'Remove photo')
        rm.append(svgIcon('close', 11, 2.3))
        rm.addEventListener('click', (e) => {
          e.stopPropagation()
          mgrDraft.splice(idx, 1)
          renderMgrGrid()
        })
        ctrl.append(rm)
        card.append(ctrl)

        card.addEventListener('dragstart', (e) => {
          mgrDragIdx = idx
          card.classList.add('is-dragging')
          if (e.dataTransfer) {
            e.dataTransfer.effectAllowed = 'move'
            e.dataTransfer.setData('text/plain', String(idx))
          }
        })
        card.addEventListener('dragend', () => {
          mgrDragIdx = -1
          card.classList.remove('is-dragging')
          mgrGrid.querySelectorAll('.is-over').forEach((n) => n.classList.remove('is-over'))
        })
        card.addEventListener('dragover', (e) => {
          if (mgrDragIdx < 0 || mgrDragIdx === idx) return
          e.preventDefault()
          e.stopPropagation()
          mgrGrid.querySelectorAll('.is-over').forEach((n) => n.classList.remove('is-over'))
          card.classList.add('is-over')
        })
        card.addEventListener('drop', (e) => {
          if (mgrDragIdx < 0 || mgrDragIdx === idx) return
          e.preventDefault()
          e.stopPropagation()
          const [moved] = mgrDraft.splice(mgrDragIdx, 1)
          mgrDraft.splice(idx, 0, moved)
          mgrDragIdx = -1
          renderMgrGrid()
        })

        mgrGrid.append(card)
      })

      const addTile = el('button', 'bngal-mgr-add')
      addTile.type = 'button'
      addTile.append(svgIcon('plus', 18, 1.9), el('span', '', 'Add photos'))
      addTile.addEventListener('click', () => {
        if (canSaveAsset) {
          mgrFileInput.click()
        } else {
          if (mgrUrlSlot.childElementCount) { mgrUrlSlot.textContent = ''; return }
          const form = el('form', 'bngal-url-bar')
          const input = el('input', 'bngal-url-input')
          input.type = 'url'
          input.placeholder = 'Paste image URL'
          const okBtn = el('button', 'bngal-btn-pri', 'Add')
          okBtn.type = 'submit'
          form.addEventListener('submit', (ev) => {
            ev.preventDefault()
            const val = input.value.trim()
            if (!isAllowedSrc(val)) { ctx.toast('Enter a valid image URL'); return }
            mgrDraft.push({ alt: '', src: val })
            mgrUrlSlot.textContent = ''
            renderMgrGrid()
          })
          form.append(input, okBtn)
          mgrUrlSlot.append(form)
          input.focus()
        }
      })
      mgrGrid.append(addTile)
    }

    mgrFileInput.addEventListener('change', async () => {
      if (!mgrFileInput.files || !mgrFileInput.files.length) return
      const added = await saveImageFiles(mgrFileInput.files)
      mgrFileInput.value = ''
      if (added.length) {
        mgrDraft.push(...added)
        renderMgrGrid()
      }
    })

    let mgrFileDragDepth = 0
    const hasFiles = (e) => e.dataTransfer && Array.from(e.dataTransfer.types || []).indexOf('Files') >= 0
    mgr.addEventListener('dragenter', (e) => {
      if (mgrDragIdx >= 0 || !hasFiles(e)) return
      e.preventDefault()
      mgrFileDragDepth++
      mgr.classList.add('is-drag-over')
    })
    mgr.addEventListener('dragover', (e) => {
      if (mgrDragIdx >= 0 || !hasFiles(e)) return
      e.preventDefault()
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
    })
    mgr.addEventListener('dragleave', (e) => {
      if (mgrDragIdx >= 0 || !hasFiles(e)) return
      mgrFileDragDepth = Math.max(0, mgrFileDragDepth - 1)
      if (mgrFileDragDepth === 0) mgr.classList.remove('is-drag-over')
    })
    mgr.addEventListener('drop', async (e) => {
      if (mgrDragIdx >= 0 || !hasFiles(e)) return
      e.preventDefault()
      mgrFileDragDepth = 0
      mgr.classList.remove('is-drag-over')
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
        const added = await saveImageFiles(e.dataTransfer.files)
        if (added.length) {
          mgrDraft.push(...added)
          renderMgrGrid()
        }
      }
    })

    mgrClose.addEventListener('click', () => mgr.close())
    mgrCancel.addEventListener('click', () => mgr.close())
    mgr.addEventListener('click', (e) => { if (e.target === mgr) mgr.close() })
    mgrSave.addEventListener('click', async () => {
      const fn = mgrOnSave
      const next = mgrDraft.map((it) => ({ alt: it.alt, src: it.src }))
      mgrSave.disabled = true
      try {
        if (fn) await fn(next)
        mgr.close()
      } finally {
        mgrSave.disabled = false
      }
    })

    const openManager = (items, onSave) => {
      mgrDraft = items.map((it) => ({ alt: it.alt, src: it.src }))
      mgrOnSave = onSave
      mgrUrlSlot.textContent = ''
      renderMgrGrid()
      if (!mgr.isConnected) document.body.appendChild(mgr)
      if (!mgr.open && typeof mgr.showModal === 'function') mgr.showModal()
    }

    ctx.onDispose(() => {
      window.removeEventListener('popstate', onPopState)
      if (lb.open) lb.close()
      lb.remove()
      if (mgr.open) mgr.close()
      mgr.remove()
    })

    // ---- Per-note mutation queue -------------------------------------------

    const noteQueues = new Map()
    const enqueue = (noteId, fn) => {
      const prev = noteQueues.get(noteId) || Promise.resolve()
      const next = prev.then(fn, fn)
      noteQueues.set(noteId, next)
      next.finally(() => { if (noteQueues.get(noteId) === next) noteQueues.delete(noteId) })
      return next
    }

    // ---- Code block renderer -----------------------------------------------

    ctx.registerCodeBlockRenderer('gallery', (host, source, context) => {
      const editor = Boolean(context && context.editor)
      const writable = editor && canWrite
      let currentSource = String(source || '')
      let items = parseGallery(currentSource)

      const mutateGallery = (transform) => {
        const noteId = ctx.vault.getActiveNoteId()
        if (!noteId || !canWrite) return Promise.resolve(false)
        return enqueue(noteId, async () => {
          const text = await ctx.vault.readNote(noteId)
          if (typeof text !== 'string') return false
          const hit = findGalleryFence(text, currentSource)
          if (!hit) return false
          const nextBodyLines = transform([...hit.fence.bodyLines])
          if (!nextBodyLines) return false
          const nextLines = [
            ...hit.lines.slice(0, hit.fence.start + 1),
            ...nextBodyLines,
            ...hit.lines.slice(hit.fence.end),
          ]
          const nextSource = nextBodyLines.join('\n')
          const ok = await ctx.vault.writeNote(noteId, nextLines.join(hit.eol))
          if (ok) {
            currentSource = nextSource
            items = parseGallery(currentSource)
          }
          return ok
        })
      }

      const replaceAllEntries = (entries) => mutateGallery(() => {
        if (!entries.length) return ['']
        return entries.map((e) => '![' + (e.alt || '') + '](' + e.src + ')')
      })

      const appendEntries = (entries) => {
        if (!entries.length) return Promise.resolve(false)
        return mutateGallery((lines) => {
          while (lines.length && !lines[lines.length - 1].trim()) lines.pop()
          for (let i = 0; i < entries.length; i++) {
            lines.push('![' + entries[i].alt + '](' + entries[i].src + ')')
          }
          return lines
        })
      }

      const fileInput = el('input')
      fileInput.type = 'file'
      fileInput.accept = 'image/*'
      fileInput.multiple = true
      fileInput.hidden = true
      fileInput.addEventListener('change', async () => {
        if (!fileInput.files || !fileInput.files.length) return
        const entries = await saveImageFiles(fileInput.files)
        fileInput.value = ''
        if (entries.length) await appendEntries(entries)
      })

      const root = el('div', 'bngal')
      let stripWrap = null
      let stripEl = null
      let urlBar = null

      const openUrlPrompt = (afterEl) => {
        if (urlBar) { urlBar.remove(); urlBar = null; return }
        const form = el('form', 'bngal-url-bar')
        const input = el('input', 'bngal-url-input')
        input.type = 'url'
        input.placeholder = 'Paste image URL'
        const addBtn = el('button', 'bngal-btn-pri', 'Add')
        addBtn.type = 'submit'
        const cancelBtn = el('button', 'bngal-btn-sec', 'Cancel')
        cancelBtn.type = 'button'
        cancelBtn.addEventListener('click', () => { form.remove(); urlBar = null })
        input.addEventListener('keydown', (ev) => {
          if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); form.remove(); urlBar = null }
        })
        form.addEventListener('submit', async (ev) => {
          ev.preventDefault()
          const val = input.value.trim()
          if (!isAllowedSrc(val)) { ctx.toast('Enter a valid image URL'); return }
          addBtn.disabled = true
          const ok = await appendEntries([{ alt: '', src: val }])
          if (!ok) addBtn.disabled = false
          else { form.remove(); urlBar = null }
        })
        form.append(input, addBtn, cancelBtn)
        afterEl.after(form)
        urlBar = form
        input.focus()
      }

      const buildUI = () => {
        root.textContent = ''
        root.append(fileInput)
        stripWrap = null
        stripEl = null
        urlBar = null

        if (!items.length) {
          if (!writable) {
            const empty = el('div', 'bngal-drop')
            empty.append(svgIcon('image', 20, 1.7), el('div', 'bngal-drop-title', 'Empty gallery'))
            root.append(empty)
            return
          }
          const drop = el('button', 'bngal-drop')
          drop.type = 'button'
          drop.append(
            svgIcon('image', 22, 1.6),
            el('div', 'bngal-drop-title', canSaveAsset ? 'Add photos or drop images here' : 'Add image URLs to gallery'),
            el('div', 'bngal-drop-sub', canSaveAsset ? 'Select multiple images from your device' : 'Click to paste an image link'),
          )
          drop.addEventListener('click', (e) => {
            e.stopPropagation()
            if (canSaveAsset) fileInput.click()
            else openUrlPrompt(drop)
          })
          root.append(drop)
          return
        }

        if (editor) {
          const head = el('div', 'bngal-head')
          if (writable) {
            const manageBtn = el('button', 'bngal-act')
            manageBtn.type = 'button'
            manageBtn.title = 'Reorder, add, or remove photos'
            manageBtn.append(svgIcon('manage', 12, 2), el('span', '', 'Manage'))
            manageBtn.addEventListener('click', (e) => {
              e.stopPropagation()
              openManager(items, replaceAllEntries)
            })
            head.append(manageBtn)
          }
          const editBtn = el('span', 'bngal-act')
          editBtn.setAttribute('role', 'button')
          editBtn.tabIndex = 0
          editBtn.dataset.bngalEditMd = '1'
          editBtn.append(svgIcon('code', 12, 2), el('span', '', 'Edit Markdown'))
          editBtn.addEventListener('keydown', (ev) => {
            if (ev.key === 'Enter' || ev.key === ' ') {
              ev.preventDefault()
              const lineEl = host.closest('.blinknote-line')
              const line = lineEl ? Number(lineEl.dataset.line) : NaN
              const noteId = ctx.vault.getActiveNoteId()
              if (noteId && Number.isFinite(line)) void ctx.vault.openNote(noteId, { line, col: 0 })
            }
          })
          head.append(editBtn)
          root.append(head)
        }

        stripWrap = el('div', 'bngal-strip-wrap')
        const strip = el('div', 'bngal-strip')
        stripEl = strip
        strip.setAttribute('role', 'region')
        strip.setAttribute('aria-label', 'Photo gallery')

        items.forEach((item, idx) => {
          const tile = el('div', 'bngal-tile')
          const openBtn = el('button', 'bngal-open')
          openBtn.type = 'button'
          openBtn.setAttribute('aria-label', item.alt ? 'View ' + item.alt : 'View photo ' + (idx + 1))
          const img = el('img', 'bngal-img')
          img.alt = item.alt || ''
          img.loading = 'lazy'
          img.decoding = 'async'
          resolveSrc(item.src, img)
          openBtn.append(img)
          openBtn.addEventListener('click', (e) => {
            e.stopPropagation()
            openLb(items, idx)
          })
          tile.append(openBtn)
          strip.append(tile)
        })

        stripWrap.append(strip)
        root.append(stripWrap)
      }

      // Drag-and-drop image files directly onto the gallery
      if (writable) {
        let dragDepth = 0
        root.addEventListener('dragenter', (e) => {
          if (!hasFiles(e)) return
          e.preventDefault()
          e.stopPropagation()
          dragDepth++
          root.classList.add('is-drag-over')
        })
        root.addEventListener('dragover', (e) => {
          if (!hasFiles(e)) return
          e.preventDefault()
          e.stopPropagation()
          if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
        })
        root.addEventListener('dragleave', (e) => {
          if (!hasFiles(e)) return
          dragDepth = Math.max(0, dragDepth - 1)
          if (dragDepth === 0) root.classList.remove('is-drag-over')
        })
        root.addEventListener('drop', async (e) => {
          if (!hasFiles(e)) return
          e.preventDefault()
          e.stopPropagation()
          dragDepth = 0
          root.classList.remove('is-drag-over')
          if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
            const entries = await saveImageFiles(e.dataTransfer.files)
            if (entries.length) await appendEntries(entries)
          }
        })
      }

      buildUI()
      host.replaceChildren(root)

      // Span the full canvas width so scrolled photos glide all the way to the
      // left edge of the viewport, while padding-left aligns photo #1 with the
      // note's text column at rest.
      const fitFullBleed = () => {
        if (!stripWrap || !stripEl || !host.isConnected) return
        const container = host.closest('.blinknote-canvas-scroll') || host.closest('.blinknote-preview')
        if (!container) {
          stripWrap.style.width = ''
          stripWrap.style.marginLeft = ''
          stripEl.style.paddingLeft = ''
          stripEl.style.scrollPaddingLeft = ''
          return
        }
        const cr = container.getBoundingClientRect()
        const hr = host.getBoundingClientRect()
        if (cr.width <= 0 || hr.width <= 0) return
        const leftOffset = Math.max(0, Math.round(hr.left - cr.left))
        const fullW = Math.max(hr.width, Math.round(cr.width))
        if (fullW > hr.width + 2) {
          stripWrap.style.width = fullW + 'px'
          stripWrap.style.marginLeft = -leftOffset + 'px'
          stripEl.style.paddingLeft = leftOffset + 'px'
          stripEl.style.scrollPaddingLeft = leftOffset + 'px'
        } else {
          stripWrap.style.width = ''
          stripWrap.style.marginLeft = ''
          stripEl.style.paddingLeft = ''
          stripEl.style.scrollPaddingLeft = ''
        }
      }
      const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(fitFullBleed) : null
      const scrollHost = host.closest('.blinknote-canvas-scroll') || host.closest('.blinknote-preview')
      if (ro && scrollHost) ro.observe(scrollHost)
      if (ro) ro.observe(host)
      window.addEventListener('resize', fitFullBleed)
      requestAnimationFrame(fitFullBleed)

      const onPress = (e) => {
        const t = e.target
        if (t && t.closest && t.closest('[data-bngal-edit-md]')) return
        e.stopPropagation()
      }
      root.addEventListener('mousedown', onPress)
      root.addEventListener('pointerdown', onPress)
      root.addEventListener('pointerup', onPress)

      return () => {
        if (ro) ro.disconnect()
        window.removeEventListener('resize', fitFullBleed)
        root.removeEventListener('mousedown', onPress)
        root.removeEventListener('pointerdown', onPress)
        root.removeEventListener('pointerup', onPress)
        root.remove()
      }
    })

    ctx.registerCommand({
      id: 'community.gallery.insert',
      title: 'Photo gallery',
      description: 'Horizontal square-cropped strip of photos',
      slashTrigger: 'gallery',
      keywords: ['gallery', 'photos', 'images', 'carousel', 'strip', 'album'],
      hint: '```gallery',
      execute(editorCtx) {
        const lines = ['```gallery', '', '```']
        let prefix = ''
        let suffix = ''
        try {
          const text = ctx.editor.getText()
          const cursor = ctx.editor.getCursor()
          const all = text.split('\n')
          const line = all[cursor.line] || ''
          const before = line.slice(0, cursor.col)
          const after = line.slice(cursor.col)
          if (before.trim()) prefix = '\n\n'
          else if (cursor.line > 0 && (all[cursor.line - 1] || '').trim()) prefix = '\n'
          if (after.trim()) suffix = '\n\n'
          else if (cursor.line + 1 >= all.length) suffix = '\n'
        } catch (err) {
          // Fall back to a plain insert.
        }
        const body = lines.join('\n')
        const leading = prefix.split('\n').length - 1
        editorCtx.insertBlockText(prefix + body + suffix, leading + 3, 0)
      },
    })
  },
}
