#!/usr/bin/env node
// Rebuilds index.json from plugins/*/manifest.json and themes/*/theme.json.
// Run with `node scripts/build-index.mjs`; add `--check` in CI to fail when index.json is stale.
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')
const dirs = (name) => readdirSync(join(root, name), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort()
const fail = (msg) => { console.error(msg); process.exit(1) }
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

const plugins = dirs('plugins').map((dir) => {
  const manifest = JSON.parse(readFileSync(join(root, 'plugins', dir, 'manifest.json'), 'utf8'))
  const file = join(root, 'plugins', dir, 'plugin.js')
  if (!existsSync(file)) fail(`plugins/${dir}: plugin.js is missing`)
  const code = readFileSync(file)
  if (manifest.id !== dir) fail(`plugins/${dir}: manifest id "${manifest.id}" must equal the directory name`)
  if (!/^[a-z0-9][a-z0-9.-]{1,47}$/.test(dir)) fail(`plugins/${dir}: invalid id`)
  if (code.length > 65536) fail(`plugins/${dir}: plugin.js is over 64 KB`)
  for (const key of ['name', 'author', 'description', 'version']) {
    if (!str(manifest[key], 200)) fail(`plugins/${dir}: manifest "${key}" is required`)
  }
  const readmeFile = join(root, 'plugins', dir, 'README.md')
  return {
    id: dir,
    name: str(manifest.name, 48),
    author: str(manifest.author, 48),
    description: str(manifest.description, 140),
    version: str(manifest.version, 24),
    apiVersion: Number.isInteger(manifest.apiVersion) ? manifest.apiVersion : 1,
    tags: Array.isArray(manifest.tags) ? manifest.tags.filter((t) => typeof t === 'string').slice(0, 6) : [],
    path: `plugins/${dir}/plugin.js`,
    ...(existsSync(readmeFile) ? { readme: `plugins/${dir}/README.md` } : {}),
    sha256: sha256(code),
  }
})

const themes = dirs('themes').map((dir) => {
  const file = join(root, 'themes', dir, 'theme.json')
  if (!existsSync(file)) fail(`themes/${dir}: theme.json is missing`)
  const raw = readFileSync(file)
  const theme = JSON.parse(raw.toString('utf8'))
  if (theme.id !== dir) fail(`themes/${dir}: theme id "${theme.id}" must equal the directory name`)
  if (!/^[a-z0-9][a-z0-9-]{0,31}$/.test(dir)) fail(`themes/${dir}: invalid id`)
  if (theme.appearance !== 'light' && theme.appearance !== 'dark') fail(`themes/${dir}: appearance must be light or dark`)
  for (const key of ['name', 'author', 'description', 'version']) {
    if (!str(theme[key], 200)) fail(`themes/${dir}: "${key}" is required`)
  }
  const t = theme.tokens ?? {}
  const readmeFile = join(root, 'themes', dir, 'README.md')
  return {
    id: dir,
    name: str(theme.name, 40),
    author: str(theme.author, 48),
    description: str(theme.description, 140),
    version: str(theme.version, 24),
    appearance: theme.appearance,
    // Enough colour to draw a swatch without downloading the theme.
    preview: {
      bg: str(t['--blinknote-bg'], 32),
      sidebar: str(t['--blinknote-sidebar-bg'], 32),
      text: str(t['--blinknote-text'], 32),
      accent: str(t['--blinknote-accent'], 32),
    },
    path: `themes/${dir}/theme.json`,
    ...(existsSync(readmeFile) ? { readme: `themes/${dir}/README.md` } : {}),
    sha256: sha256(raw),
  }
})

const next = JSON.stringify({ version: 1, plugins, themes }, null, 2) + '\n'
const target = join(root, 'index.json')
if (process.argv.includes('--check')) {
  if (!existsSync(target) || readFileSync(target, 'utf8') !== next) fail('index.json is stale. Run: node scripts/build-index.mjs')
  console.log(`index.json is up to date (${plugins.length} plugins, ${themes.length} themes)`)
} else {
  writeFileSync(target, next)
  console.log(`Wrote index.json (${plugins.length} plugins, ${themes.length} themes)`)
}
