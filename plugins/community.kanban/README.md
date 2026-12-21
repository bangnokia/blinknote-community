# Kanban

Turn a plain markdown code block into a calm Kanban board. Columns are `##` headings and cards are `- [ ]` task items, with support for `#tags`, due dates, and `[[wiki links]]`.

## Example

````markdown
```kanban
## To do
- [ ] Draft project outline #planning
- [ ] Review mockups

## Doing
- [ ] Build prototype [[Design Notes]]

## Done
- [x] Kickoff call
```
````

## Usage

- Type **`/kanban`** in any note to insert a starter board.
- Your board stays plain Markdown, so it syncs cleanly and remains readable anywhere.
- Boards automatically expand to the full available canvas width so multi-column layouts breathe without getting trapped in the narrow text column.

## Changelog

### 1.1.0
- Kanban boards now break out of the narrow reading column to use the full available canvas width, dynamically resizing as the sidebar or window changes.

### 1.0.0
- Initial release.
