# Blink Note community registry

Themes and plugins that Blink Note lists under **Settings → Appearance → Browse community themes** and **Settings → Plugins → Browse community plugins**.

The app reads `index.json` from this repository, then downloads the one file a user chooses to install and checks it against the SHA-256 in the index. Nothing here runs or downloads until someone clicks **Install**.

## Layout

```
index.json                      generated; do not edit by hand
plugins/<id>/plugin.js          the plugin: one ES module, no imports, at most 64 KB
plugins/<id>/manifest.json      id, name, author, description, version, apiVersion, tags, codeBlocks
themes/<id>/theme.json          the theme, including name, author, description, version
types/blinknote-plugin.d.ts     the plugin API types
scripts/build-index.mjs         rebuilds index.json
tests/                          checks for plugins with logic of their own (`node --test tests/*.test.mjs`)
```

The directory name is the id. Plugin ids are 2-48 characters of `a-z 0-9 . -` (for example `community.pomodoro`); theme ids are 1-32 characters of `a-z 0-9 -`.

## Adding or updating an entry

1. Add or edit the files under `plugins/<id>/` or `themes/<id>/`. Raise `version` on every change, or installed copies will not be offered the update.
2. Run `node scripts/build-index.mjs` and commit the regenerated `index.json` with your change.
3. Open a pull request. CI runs `node scripts/build-index.mjs --check`.

### Plugin rules

- One file, `export default { kind: 'plugin', id, name, description, version, apiVersion: 1, activate(ctx) { … } }`, matching `manifest.json`.
- No imports, no network requests, no `eval`. Plugins run with full access to the user's notes, so anything that sends data anywhere will not be accepted.
- Everything a plugin adds must go away when it is disabled: use the `ctx.register*`, `ctx.addStyle`, `ctx.setInterval` and `ctx.onDispose` helpers.
- Style with the `--blinknote-*` CSS variables so the plugin follows the active theme. Font weights 400, 500, 600 or 700; whole-pixel font sizes.
- Command ids and code-block languages must be new and prefixed with the plugin id. List every code-block language in `manifest.json` under `codeBlocks`.
- It must work on a phone: no hover-only controls, comfortable touch targets.

`manifest.json`:

```json
{
  "id": "community.example",
  "name": "Example",
  "author": "Your name",
  "description": "One line, at most 140 characters.",
  "version": "1.0.0",
  "apiVersion": 1,
  "tags": ["example"],
  "codeBlocks": []
}
```

### Theme rules

- `theme.json` is the theme the app installs, plus `author`, `description` and `version`.
- Set every colour token, not only the background and accent: the built-in fallbacks carry the default accent in the soft, selection and caret colours.
- `--blinknote-bg`, `--blinknote-sidebar-bg`, `--blinknote-text` and `--blinknote-accent` must be six-digit hex; the browser draws its swatch from them.
- Values and `css` may only use safe CSS functions. `url()`, `image-set()`, `@import`, `@font-face` and backslash escapes are refused by the app.
- Keep body text at a contrast of at least 7:1 against the background.

## Trying your work before it is listed

Open a notes folder in Blink Note and put the file in `.blink/plugins/` or `.blink/themes/`. It reloads on every save. Plugins ask for approval once in **Settings → Plugins**.
