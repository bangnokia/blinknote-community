// Templates for Blink Note.
// Built-in templates and your own, inserted at the caret from the / menu or the
// Cmd/Ctrl+K palette. Any note titled "Template: Name" becomes a template called
// "Name". Variables such as {{date}}, {{date+7d}}, {{title}} and {{cursor}} are
// filled in when the template is inserted.

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const CURSOR = '\u0000'
const TEMPLATE_TITLE = /^template\s*:\s*(.*\S)\s*$/i

// ---------------------------------------------------------------------------
// Dates (always local time)

const pad = (n) => (n < 10 ? '0' : '') + n

function isoWeek(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  const day = (d.getDay() + 6) % 7 // Monday = 0
  d.setDate(d.getDate() - day + 3) // Thursday of this week
  const firstThursday = new Date(d.getFullYear(), 0, 4)
  const firstDay = (firstThursday.getDay() + 6) % 7
  firstThursday.setDate(firstThursday.getDate() - firstDay + 3)
  return { week: 1 + Math.round((d.getTime() - firstThursday.getTime()) / (7 * 86400000)), year: d.getFullYear() }
}

function shift(base, sign, amount, unit) {
  const d = new Date(base.getTime())
  const n = sign === '-' ? -amount : amount
  if (unit === 'd') d.setDate(d.getDate() + n)
  else if (unit === 'w') d.setDate(d.getDate() + n * 7)
  else {
    // Months and years keep the day of month where possible (Jan 31 + 1m = Feb 28).
    const day = d.getDate()
    d.setDate(1)
    if (unit === 'm') d.setMonth(d.getMonth() + n)
    else d.setFullYear(d.getFullYear() + n)
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
    d.setDate(Math.min(day, last))
  }
  return d
}

// Moment-style tokens: YYYY YY MMMM MMM MM M DD D dddd ddd HH H hh h mm A a ww w gggg. [text] is literal.
const FORMAT_TOKENS = /\[([^\]]*)\]|YYYY|YY|MMMM|MMM|MM|M|DD|D|dddd|ddd|HH|H|hh|h|mm|A|a|ww|w|gggg/g

function formatDate(d, format) {
  const hours12 = d.getHours() % 12 || 12
  const iso = isoWeek(d)
  return format.replace(FORMAT_TOKENS, (token, literal) => {
    if (literal !== undefined) return literal
    switch (token) {
      case 'YYYY': return String(d.getFullYear())
      case 'YY': return String(d.getFullYear()).slice(-2)
      case 'MMMM': return MONTHS[d.getMonth()]
      case 'MMM': return MONTHS[d.getMonth()].slice(0, 3)
      case 'MM': return pad(d.getMonth() + 1)
      case 'M': return String(d.getMonth() + 1)
      case 'DD': return pad(d.getDate())
      case 'D': return String(d.getDate())
      case 'dddd': return WEEKDAYS[d.getDay()]
      case 'ddd': return WEEKDAYS[d.getDay()].slice(0, 3)
      case 'HH': return pad(d.getHours())
      case 'H': return String(d.getHours())
      case 'hh': return pad(hours12)
      case 'h': return String(hours12)
      case 'mm': return pad(d.getMinutes())
      case 'A': return d.getHours() < 12 ? 'AM' : 'PM'
      case 'a': return d.getHours() < 12 ? 'am' : 'pm'
      case 'ww': return pad(iso.week)
      case 'w': return String(iso.week)
      case 'gggg': return String(iso.year)
      default: return token
    }
  })
}

// ---------------------------------------------------------------------------
// Variables

const DATE_VARS = {
  date: { format: 'YYYY-MM-DD' },
  today: { format: 'YYYY-MM-DD' },
  yesterday: { format: 'YYYY-MM-DD', days: -1 },
  tomorrow: { format: 'YYYY-MM-DD', days: 1 },
  time: { format: 'HH:mm' },
  now: { format: 'YYYY-MM-DD HH:mm' },
  weekday: { format: 'dddd' },
  week: { format: 'w' },
  month: { format: 'MMMM' },
  year: { format: 'YYYY' },
}

// {{name}}, {{name+7d}}, {{name - 1w}}, {{name:format}}, {{name+1m:format}}
const VARIABLE = /\{\{\s*([a-zA-Z]+)\s*(?:([+-])\s*(\d{1,4})\s*([dwmy]))?\s*(?::([^{}]*))?\}\}/g

function noteHeading(text) {
  const lines = String(text || '').split('\n')
  let inFence = false
  for (const line of lines) {
    if (/^\s*(```|~~~)/.test(line)) inFence = !inFence
    if (inFence) continue
    const m = /^\s{0,3}#{1,6}\s+(.*?)(?:\s+#+)?\s*$/.exec(line)
    if (m && m[1]) return m[1]
  }
  return ''
}

function resolveVariables(template, env) {
  let placed = false
  return template.replace(VARIABLE, (whole, rawName, sign, amount, unit, format) => {
    const name = rawName.toLowerCase()
    if (name === 'cursor') {
      if (placed) return ''
      placed = true
      return CURSOR
    }
    if (name === 'title') return env.title
    const spec = DATE_VARS[name]
    if (!spec) return whole
    let d = new Date(env.now.getTime())
    if (spec.days) d = shift(d, '+', spec.days, 'd')
    if (sign) d = shift(d, sign, Number(amount), unit)
    const fmt = format !== undefined && format.trim() ? format.trim() : spec.format
    return formatDate(d, fmt)
  })
}

// ---------------------------------------------------------------------------
// Built-in templates. `heading` is used only when the note is still empty, so
// inserting into a note that already has a title does not add a second one.

const BUILTINS = [
  {
    key: 'meeting',
    name: 'Meeting notes',
    description: 'Agenda, notes, decisions, action items',
    keywords: ['meeting', 'agenda', 'minutes', 'sync', 'call'],
    heading: '# Meeting · {{date}}',
    body: [
      '**When:** {{weekday}}, {{date:MMMM D}} at {{time}}',
      '**Attendees:** {{cursor}}',
      '',
      '## Agenda',
      '- ',
      '',
      '## Notes',
      '- ',
      '',
      '## Decisions',
      '- ',
      '',
      '## Action items',
      '- [ ] ',
    ],
  },
  {
    key: 'journal',
    name: 'Daily journal',
    description: 'Intentions, log and an evening reflection',
    keywords: ['daily', 'diary', 'journal', 'day', 'morning', 'reflection'],
    heading: '# {{date}} · {{weekday}}',
    body: [
      '## Today I want to',
      '- {{cursor}}',
      '',
      '## Grateful for',
      '- ',
      '',
      '## Log',
      '- {{time}} ',
      '',
      '## Reflection',
      '**What went well?** ',
      '**What would I do differently?** ',
      '',
      '← [[{{yesterday}}]] · [[{{tomorrow}}]] →',
    ],
  },
  {
    key: 'weekly',
    name: 'Weekly review',
    description: 'Wins, lessons, open loops, next week',
    keywords: ['weekly', 'review', 'retro', 'week', 'reflection', 'gtd'],
    heading: '# Week {{week}} review · {{date}}',
    body: [
      '## Wins',
      '- {{cursor}}',
      '',
      '## What didn’t go to plan',
      '- ',
      '',
      '## Lessons',
      '- ',
      '',
      '## Open loops',
      '- [ ] ',
      '',
      '## Top three for next week',
      '1. ',
      '2. ',
      '3. ',
      '',
      'Next review: {{date+7d:dddd, MMMM D}}',
    ],
  },
  {
    key: 'brief',
    name: 'Project brief',
    description: 'Problem, goal, scope, milestones, risks',
    keywords: ['project', 'brief', 'plan', 'spec', 'proposal', 'one-pager'],
    heading: '# Project brief',
    body: [
      '**Owner:** ',
      '**Status:** Draft, {{date}}',
      '**Target:** {{date+30d}}',
      '',
      '## Problem',
      '{{cursor}}',
      '',
      '## Goal',
      'What does done look like, and how will we know?',
      '',
      '## Scope',
      '**In**',
      '- ',
      '',
      '**Out**',
      '- ',
      '',
      '## Milestones',
      '- [ ] ',
      '',
      '## Risks and open questions',
      '- ',
    ],
  },
  {
    key: 'decision',
    name: 'Decision record',
    description: 'Context, options, decision, consequences',
    keywords: ['decision', 'adr', 'architecture', 'record', 'choice', 'rfc'],
    heading: '# Decision: ',
    body: [
      '**Status:** Proposed',
      '**Date:** {{date}}',
      '**Deciders:** ',
      '',
      '## Context',
      '{{cursor}}',
      '',
      '## Options',
      '1. ',
      '2. ',
      '',
      '## Decision',
      '',
      '',
      '## Consequences',
      '- ',
    ],
  },
  {
    key: 'book',
    name: 'Book notes',
    description: 'Summary, key ideas, quotes, takeaways',
    keywords: ['book', 'reading', 'literature', 'notes', 'summary', 'quotes'],
    heading: '# ',
    body: [
      '**Author:** {{cursor}}',
      '**Started:** {{date}}',
      '**Finished:** ',
      '**Rating:** /5',
      '',
      '## In one sentence',
      '',
      '',
      '## Key ideas',
      '- ',
      '',
      '## Quotes',
      '> ',
      '',
      '## How I’ll use this',
      '- [ ] ',
      '',
      '#book',
    ],
  },
  {
    key: '1on1',
    name: '1:1',
    description: 'Their topics, mine, feedback, follow-ups',
    keywords: ['one on one', 'one-on-one', '1:1', 'oneonone', 'manager', 'check-in'],
    heading: '# 1:1 · {{date}}',
    body: [
      '**With:** {{cursor}}',
      '',
      '## Their topics',
      '- ',
      '',
      '## My topics',
      '- ',
      '',
      '## Feedback',
      '- ',
      '',
      '## Follow-ups',
      '- [ ] ',
      '',
      'Next 1:1: {{date+7d:dddd, MMMM D}}',
    ],
  },
  {
    key: 'bug',
    name: 'Bug report',
    description: 'Steps to reproduce, expected and actual',
    keywords: ['bug', 'issue', 'defect', 'report', 'repro', 'qa'],
    heading: '# Bug: ',
    body: [
      '**Reported:** {{date}} {{time}}',
      '**Severity:** Low / Medium / High',
      '**Environment:** ',
      '',
      '## Summary',
      '{{cursor}}',
      '',
      '## Steps to reproduce',
      '1. ',
      '2. ',
      '3. ',
      '',
      '## Expected',
      '',
      '',
      '## Actual',
      '',
      '',
      '## Notes',
      '- ',
    ],
  },
]

// Headings that end in ": " or are just "# " invite the user to type a title,
// so the caret goes there instead of into the body.
function builtinText(tpl, withHeading) {
  const body = tpl.body.join('\n')
  if (!withHeading) return body
  if (/(:|#) $/.test(tpl.heading)) return tpl.heading + '{{cursor}}\n\n' + body.replace(/\{\{\s*cursor\s*\}\}/g, '')
  return tpl.heading + '\n\n' + body
}

// The template note's own title line is not part of the template.
function stripTemplateTitle(content) {
  const lines = String(content || '').replace(/\r\n?/g, '\n').split('\n')
  let i = 0
  while (i < lines.length && !lines[i].trim()) i++
  if (i < lines.length && TEMPLATE_TITLE.test(lines[i].trim().replace(/^#{1,6}\s+/, ''))) i++
  while (i < lines.length && !lines[i].trim()) i++
  return lines.slice(i).join('\n').replace(/\s+$/, '')
}

function slugify(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32)
}

const HELP = [
  '> **Templates**',
  '> Type `/` and a template name (meeting, journal, weekly, brief, decision, book, 1on1, bug), or press Ctrl/Cmd+K and search “template”.',
  '> **Make your own:** create a note titled `Template: Standup`. Everything below its title becomes the “Standup” template, ready in both menus.',
  '> **Variables:** `{{date}}`, `{{time}}`, `{{weekday}}`, `{{week}}`, `{{title}}` (this note’s first heading), `{{date+7d}}` or `{{date-1w}}` (d, w, m, y), `{{date:dddd, MMMM D}}` for a custom format, and `{{cursor}}` for where the caret lands.',
]

export default {
  kind: 'plugin',
  id: 'community.templates',
  name: 'Templates',
  description: 'Meeting, journal, review and more from / or Cmd+K. Notes titled “Template: Name” become your own. Supports {{date}} and {{cursor}}.',
  version: '1.0.0',
  apiVersion: 1,

  activate(ctx) {
    // ----- Insertion ------------------------------------------------------

    const environment = () => {
      const text = safe(() => ctx.editor.getText(), '')
      let title = noteHeading(text)
      if (!title) {
        const id = safe(() => ctx.vault.getActiveNoteId(), '')
        const note = id ? safe(() => ctx.vault.listNotes(), []).find((n) => n.id === id) : null
        if (note && note.title && note.title !== 'Untitled') title = note.title
      }
      return { now: new Date(), title, text }
    }

    // Where the caret is, and whether the template should start on a fresh line.
    const placement = (text) => {
      const cursor = safe(() => ctx.editor.getCursor(), { line: 0, col: 0 })
      const lines = text.split('\n')
      const line = lines[cursor.line] || ''
      const before = line.slice(0, cursor.col)
      const after = line.slice(cursor.col)
      const others = lines.some((l, i) => i !== cursor.line && l.trim())
      let prefix = ''
      if (before.trim()) prefix = '\n\n'
      else if (cursor.line > 0 && (lines[cursor.line - 1] || '').trim()) prefix = '\n'
      return { prefix, suffix: after.trim() ? '\n\n' : '', empty: !others && !line.trim() }
    }

    // Returns the final text and the caret position relative to the insertion point.
    const prepare = (rawTemplate, env, where) => {
      const resolved = resolveVariables(rawTemplate, env)
      const full = where.prefix + resolved + where.suffix
      let at = full.indexOf(CURSOR)
      const text = full.split(CURSOR).join('')
      if (at < 0) at = where.prefix.length + resolved.length
      const head = text.slice(0, at)
      const lineOffset = head.split('\n').length - 1
      const col = lineOffset === 0 ? at : at - head.lastIndexOf('\n') - 1
      return { text, lineOffset, col }
    }

    const insert = (getTemplate, editorCtx) => {
      const env = environment()
      const where = placement(env.text)
      const raw = getTemplate(where.empty, env)
      if (raw === null || raw === undefined) return
      if (!raw.trim()) {
        ctx.toast('That template is empty')
        return
      }
      const out = prepare(raw, env, where)
      if (editorCtx) {
        editorCtx.insertBlockText(out.text, out.lineOffset, out.col)
      } else {
        // The palette can only insert at the caret; it ends after the text.
        ctx.editor.insertText(out.text)
        ctx.editor.focus()
      }
    }

    // ----- Built-in templates -----------------------------------------------

    for (const tpl of BUILTINS) {
      ctx.registerCommand({
        id: 'community.templates.' + tpl.key,
        title: tpl.name,
        description: tpl.description,
        slashTrigger: tpl.key,
        keywords: ['template'].concat(tpl.keywords),
        hint: 'template',
        execute: (editorCtx) => insert((empty) => builtinText(tpl, empty), editorCtx),
      })
    }

    // ----- Your templates: notes titled "Template: Name" ------------------

    let mine = [] // { id, name, slug }
    let signature = null
    let commandDisposers = []
    const contents = new Map() // note id -> template text

    const load = (id) =>
      Promise.resolve()
        .then(() => ctx.vault.readNote(id))
        .then((content) => {
          if (typeof content === 'string' && mine.some((t) => t.id === id)) contents.set(id, stripTemplateTitle(content))
          return contents.get(id)
        })
        .catch(() => undefined)

    const insertMine = (tpl, editorCtx) => {
      const cached = contents.get(tpl.id)
      if (cached !== undefined) {
        insert(() => cached, editorCtx)
        return
      }
      load(tpl.id).then((content) => {
        if (content === undefined) ctx.toast('Couldn’t read “Template: ' + tpl.name + '”')
        else insert(() => content, editorCtx)
      })
    }

    const scan = () => {
      const found = []
      for (const note of safe(() => ctx.vault.listNotes(), [])) {
        const m = TEMPLATE_TITLE.exec(String(note.title || '').trim())
        if (m) found.push({ id: note.id, name: m[1], slug: slugify(m[1]) || 'template' })
      }
      found.sort((a, b) => a.name.localeCompare(b.name))
      const next = found.map((t) => t.id + '\u0001' + t.name).join('\u0002')
      if (next === signature) return
      signature = next
      mine = found
      for (const dispose of commandDisposers) dispose()
      commandDisposers = []
      for (const id of Array.from(contents.keys())) if (!found.some((t) => t.id === id)) contents.delete(id)
      for (const tpl of found) {
        try {
          commandDisposers.push(ctx.registerCommand({
            id: 'community.templates.user.' + tpl.id,
            title: tpl.name,
            description: 'Your template',
            slashTrigger: tpl.slug,
            keywords: ['template', 'custom', tpl.name.toLowerCase()],
            hint: 'template',
            execute: (editorCtx) => insertMine(tpl, editorCtx),
          }))
        } catch (err) {
          // A clash with another command: the palette still offers it.
        }
        if (!contents.has(tpl.id)) load(tpl.id)
      }
    }

    let pendingScan = null
    const scheduleScan = () => {
      if (pendingScan) return
      pendingScan = ctx.setTimeout(() => {
        pendingScan = null
        scan()
      }, 300)
    }

    ctx.onVaultChange((event) => {
      if (event && event.type === 'delete') contents.delete(event.noteId)
      else if (event && mine.some((t) => t.id === event.noteId)) load(event.noteId)
      scheduleScan()
    })
    ctx.onNoteOpen(() => scheduleScan())
    ctx.onDispose(() => {
      for (const dispose of commandDisposers) dispose()
      commandDisposers = []
      contents.clear()
    })
    scan()

    // ----- Help -------------------------------------------------------------

    const insertHelp = (editorCtx) => {
      scan()
      const lines = HELP.slice()
      lines.push(mine.length
        ? '> **Yours:** ' + mine.map((t) => t.name).join(', ')
        : '> You have no templates of your own yet.')
      const text = safe(() => ctx.editor.getText(), '')
      const where = placement(text)
      // A blank line after the quote keeps the next paragraph out of it.
      const block = where.prefix + lines.join('\n') + '\n\n'
      if (editorCtx) {
        const n = block.split('\n').length - 1
        editorCtx.insertBlockText(block, n, 0)
      } else {
        ctx.editor.insertText(block)
      }
    }

    ctx.registerCommand({
      id: 'community.templates.help',
      title: 'Templates help',
      description: 'How templates and variables work',
      slashTrigger: 'templates',
      keywords: ['template', 'help', 'variables', 'custom'],
      hint: '?',
      execute: insertHelp,
    })

    // ----- Command palette --------------------------------------------------

    ctx.registerActions(() => {
      scan()
      const items = []
      for (const tpl of mine) {
        items.push({
          icon: 'note',
          title: 'Insert template: ' + tpl.name,
          keywords: 'template insert custom ' + tpl.name,
          meta: 'Yours',
          run: () => insertMine(tpl, null),
        })
      }
      for (const tpl of BUILTINS) {
        items.push({
          icon: 'compose',
          title: 'Insert template: ' + tpl.name,
          keywords: 'template insert ' + tpl.keywords.join(' '),
          meta: '/' + tpl.key,
          run: () => insert((empty) => builtinText(tpl, empty), null),
        })
      }
      items.push({
        icon: 'compose',
        title: 'New template note',
        keywords: 'template create new custom make',
        meta: 'Template: …',
        run: () => {
          let name = 'New template'
          const taken = (n) => mine.some((t) => t.name.toLowerCase() === n.toLowerCase())
          for (let i = 2; taken(name); i++) name = 'New template ' + i
          Promise.resolve()
            .then(() => ctx.vault.openOrCreateByTitle('Template: ' + name))
            .catch(() => ctx.toast('Couldn’t create the template note'))
        },
      })
      items.push({
        icon: 'contents',
        title: 'Templates help',
        keywords: 'template help variables how',
        run: () => insertHelp(null),
      })
      return items
    })
  },
}

function safe(fn, fallback) {
  try {
    const value = fn()
    return value === undefined || value === null ? fallback : value
  } catch (err) {
    return fallback
  }
}
