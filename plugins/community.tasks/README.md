# Tasks Inbox

Every `- [ ]` checkbox across your vault, gathered into one calm **Tasks** page—without changing how you write plain Markdown notes.

## Features

- **Automatic vault scan**: Finds `- [ ]` and `- [x]` checkboxes across all your notes (skipping code blocks) and keeps them in sync as you write.
- **One-click completion + Undo**: Check off tasks right inside **Tasks Inbox** or inside a `/tasks` block—the source note updates automatically, with a 6-second **Undo** bar for peace of mind.
- **Inline rescheduling**: Hover any open task to schedule it for **Today**, defer it to **Tomorrow**, or clear its due date in one click—plus **Move all to Today** on overdue tasks.
- **Today progress**: See today's date and a live completion bar (`3 of 5 done`) at the top of the Today view.
- **Quick Add**: Capture a new task at the top of the page into **Today's note**, **Inbox**, or your **Current note**. Supports `@today`, `@tomorrow`, `@nextweek`, `@mon`–`@sun`, `#tags`, and `!!` / `!!!` priority.
- **Smart views & grouping**: **Today**, **Upcoming**, **All**, and **Done** tabs, `#tag` filter chips, instant search, and **Date / Note** grouping (preserving indented subtasks in Note view).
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
- **Inside Tasks Inbox**: `N` to add a task, `/` to filter, `1–4` to switch views, `Esc` to clear filter.
- **`/tasks`**: Insert a live tasks code block.
