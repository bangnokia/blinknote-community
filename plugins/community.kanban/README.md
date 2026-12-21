# Kanban

Turn a plain Markdown ` ```kanban ` code block into a full-width, interactive Kanban board. Columns are `##` headings and cards are `- [ ]` task items—with drag-and-drop, one-click checkboxes, inline card & column creation, `#tags`, due dates, and `[[wiki links]]`.

## Features

- **Plain Markdown is the source of truth**: Every drag, checkbox toggle, inline edit, and new card writes directly back to the exact lines inside your ` ```kanban ` fence—so sync, git diffs, and **Tasks Inbox** stay 100% in sync.
- **Full-width canvas breakout**: Automatically expands past the narrow reading column to use the full editor width, resizing smoothly when you toggle the sidebar.
- **Drag-and-drop across columns**: Drag cards (including their indented subtasks) to reorder or move between columns. Dragging a task into a `Done` column automatically checks it off; dragging it back out unchecks it.
- **One-click checkboxes & inline editing**: Toggle card or subtask checkboxes directly on the board, double-click any card to edit its text, or use the `⋯` menu to move cards (great on mobile/touch) or delete them.
- **Inline `+ Add card` & `+ Add column`**: Add new cards at the bottom of any column or new columns at the right end of the board without leaving board view.
- **Edit Markdown**: Click **Edit Markdown** in the board header whenever you want to inspect or bulk-edit the raw fence.

## Example

````markdown
```kanban
## To do
- [ ] Draft project outline #planning @2026-12-25
- [ ] Review mockups

## Doing
- [ ] Build prototype [[Design Notes]]
  - [x] Wireframe layout
  - [ ] Polish spacing

## Done
- [x] Kickoff call
```
````

## Changelog

### 2.0.8
- Replaced column count pills with a minimal muted number directly beside each column title.

### 2.0.7
- Removed column backgrounds and resting borders for a cleaner, more minimal board (drop zones still highlight when dragging a card).

### 2.0.6
- Made the `+ Column` and `Edit Markdown` header actions borderless text buttons for a quieter, lighter look.

### 2.0.5
- Fixed vertical alignment of card and subtask checkboxes with the first line of text (and touch-screen sizing).

### 2.0.4
- Removed the `X of Y done` summary text from the board header for a cleaner look.

### 2.0.3
- Centered the board columns within the full-width canvas and aligned the header actions (`+ Column`, `Edit Markdown`) flush over the right edge of the last column.

### 2.0.2
- Fixed the **Edit Markdown** button so clicking it immediately reveals the raw ` ```kanban ` fence.

### 2.0.1
- Moved `+ Column` into a compact header button next to `Edit Markdown` (no wasted column space at the right end).
- Simplified each column's add-card trigger to a minimal centered `+` icon.

### 2.0.0
- Added drag-and-drop between and within columns (preserving subtasks, auto-checking into `Done`).
- Added interactive card & subtask checkboxes, inline `+ Add card` / `+ Add column`, double-click inline editing, mobile-friendly **Move to** menu, and **Edit Markdown** button.

### 1.1.0
- Kanban boards now expand to full canvas width.

### 1.0.0
- Initial release.
