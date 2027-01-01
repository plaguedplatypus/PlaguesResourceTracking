# Changelog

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
