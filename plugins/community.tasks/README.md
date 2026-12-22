# Tasks Inbox

Every `- [ ]` checkbox across your vault, gathered into one calm **Tasks** page—without changing how you write plain Markdown notes.

## Features

- **Notes as the source of truth**: Write `- [ ]` checkboxes naturally inside any note (code blocks are skipped); Tasks Inbox automatically keeps them in sync.
- **One-click completion + Undo**: Check off tasks right inside **Tasks Inbox** or inside a `/tasks` block—the source note updates automatically (with a `✅ YYYY-MM-DD` stamp) and a floating **Undo** bar lets you reverse any change.
- **Quick reschedule**: Tap the clock icon on any open task to schedule it for **Today**, **Tomorrow**, **Next week**, or **Clear date**—plus **Move all to Today** on overdue tasks.
- **Today progress**: See today's date and a live completion bar (`3 of 5 done`) at the top of the Today view.
- **Clean Open & Done views**: Group open tasks by **Date** (Overdue → Today → Tomorrow → Upcoming → Anytime) or by **Note** (preserving indented subtasks), with `#tag` filters.
- **Rich inline text**: Renders `**bold**`, `` `code` ``, and `[[Wiki Links]]` cleanly while keeping your Markdown untouched.
- **Embedded `/tasks` block**: Insert a live task list into any note with optional filters (`view`, `tag`, `limit`).

## Optional Task Syntax

Plain `- [ ] Buy groceries` works out of the box. You can optionally add:

- **Due dates**: `@2026-12-25`, `due:2026-12-25`, or `📅 2026-12-25`
- **Tags**: `#work`, `#home`, `#errands`
- **Priority**: `!!!` / `🔺` (high — red ring) or `!!` / `⏫` (medium — amber ring)

## Embedded Block Example

````markdown
```tasks
view: today
tag: #work
limit: 10
```
````

## Commands & Shortcuts

- **`Alt+Shift+T`** (`Option+Shift+T` on macOS): Open Tasks Inbox.
- **Inside Tasks Inbox**: `1` Open / `2` Done.
- **`/tasks`**: Insert a live tasks code block.

## Changelog

### 1.2.0
- On phones, Tasks sits next to Notes in the bottom bar (needs the latest Blink Note).

### 1.1.0
- Flat, quieter Tasks page: removed cards, borders and pills in favor of spacing and type.
- Removed the text filter. Narrow the list with tags, or use the app's own search.

### 1.0.6
- Fixed checkbox vertical alignment with task text and switched the sidebar icon to a cleaner list icon.

### 1.0.5
- Added more breathing room between note/date headers, task cards, and rows, with subtle count pills.

### 1.0.4
- Removed the top date summary header on the Open tab for a cleaner layout.

### 1.0.3
- Simplified tabs to **Open** and **Done** since Date grouping already organizes Overdue, Today, Tomorrow, Upcoming, and Anytime.

### 1.0.2
- Tucked task reschedule options (**Today**, **Tomorrow**, **Next week**, **Clear date**) behind a single compact clock icon so task titles have full breathing room on mobile.

### 1.0.1
- Removed the Quick Add composer from the Tasks page to keep it clean and focused on tasks from your notes.

### 1.0.0
- Initial release with Today/Upcoming/All/Done views, one-click completion + Undo, inline rescheduling, and `/tasks` blocks.
