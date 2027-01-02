# Changelog

## 1.21

### Additions

- Added experimental tracking for Incandescent energy in the visible inventory, even when the coin pouch is hidden. Only increases after the first exact count contribute to Divination totals and session rates.
- Tracking pauses when the stack disappears or its count is abbreviated at 100K. The next exact count becomes the new starting point.

### Fixes

- Fixed missed Incandescent energy gains when smaller stacks use a different icon or change appearance as they grow.

## 1.20

### Changes

- Separated resource tracking, session calculations, pricing and display controls so each can be maintained independently. Existing saves, tracking rules and controls are unchanged.
- Documented how chat messages become item gains and how manual edits affect tracker counts and session rates.

## 1.19

### Changes

- Gathering rates and goal estimates use chat timestamps to preserve the spacing between recovered gains.
- The item editor, Session, Daily History and CSV exports share GE prices that refresh on demand after 24 hours.

### Additions

- Reopening the tracker recovers uncounted gains still visible in chat with readable local timestamps from the past 12 hours.

### Fixes

- Previously counted chat gains are remembered across restarts to prevent duplicate counts.
- Switching chatboxes redetects the font and clears partial messages and line positions from the previous box.
- Fixed chat capture extending past the left edge of the game window during alignment.

## 1.18

### Changes

- The tracker saves gains from each chat scan together while keeping each item's gathering time separate.
- Session tables update changing values in place and skip background refreshes when hidden or idle.
- The tracker reuses cached prices and updates the open item's price and total value without rebuilding the item list.

## 1.17

### Changes

- Session, daily summary and CSV item rates now use each item's gathering time. Total GP/hr still uses overall active time. Older history without item timers keeps its original rates.

### Additions

- The item editor tracks gathering time separately for each item. Each timer pauses after 30 seconds without gathering that item and resumes when you gather it again.
- Seren spirits and other recognized passive rewards still count toward totals without pausing or restarting the gathering timer.
- Items with a saved goal show the estimated gathering time remaining at that item’s rate or “Reached” once you meet the goal.

### Fixes

- Fixed missed catches, bank deposits, and Seren spirit rewards when RuneScape displays 16pt chat with 20-pixel line spacing.
- Fixed misread orange and green fishing urn messages in this 16pt layout.
- Fixed missed catches, bank deposits, and Seren spirit rewards when RuneScape renders 12pt chat differently on 1440p displays.
- Fixed missed catches and porter deposits when RuneScape displays 10pt chat with 13-pixel line spacing.
- Fixed Find Chat missing the chatbox when RuneScape displays a wider Public Chat label.
- Fixed missed catches and porter deposits when RuneScape displays 14pt chat with 17-pixel line spacing.
- Fixed the reader skipping a fully visible message at the top of the chatbox.

## 1.16

- Documented chat OCR, poll updates, session timing, and price-cache behavior for maintainers.
