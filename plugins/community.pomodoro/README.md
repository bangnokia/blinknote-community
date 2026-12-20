# Pomodoro

A calm focus timer built for Blink Note. Run focus sessions and breaks from the statusbar while writing, or open the full **Pomodoro** page in the sidebar for a progress ring, 7-day history, and session logs.

## Features

- **Statusbar pill**: Start, pause, or resume your session with one click, and open the quick popover from the chevron.
- **Quick popover**: Switch directly between **Focus**, **Short**, and **Long** breaks, track progress, and adjust settings without leaving your note.
- **Full Pomodoro page**: Dedicated sidebar page with a circular progress ring, **Today / Last 7 days / Streak** stats, a 7-day focus chart, and today's session list with clickable links back to the notes you worked on.
- **Presets & custom intervals**: One-tap presets (`25 / 5`, `50 / 10`, `15 / 3`) or custom durations, auto-start, and an optional Web Audio chime.
- **Reliable timing**: Computed from wall-clock timestamps so the timer stays accurate across background tabs, sleep, reloads, and multiple windows.

## Commands & Shortcuts

- **`Alt+Shift+P`** (`Option+Shift+P` on macOS): Start, pause, or resume the current timer.
- **`/pomodoro`**: Insert the last finished focus session as a markdown list item (`- Pomodoro 14:00–14:25 (25 min focus)`).
- **Command Palette (`Cmd/Ctrl+K`)**: Start/pause, reset, skip, open the Pomodoro page, or open settings.

## Changelog

### 2.0.0
- Added full **Pomodoro** sidebar page with progress ring, 7-day chart, streak tracking, and clickable session history.
- Redesigned quick popover with phase switcher, progress bar, presets, and collapsible settings.
- Fixed popover clipping when the sidebar is hidden or on narrow windows.

### 1.0.0
- Initial release with statusbar timer, popover, and `/pomodoro` log command.
