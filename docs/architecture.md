# Tracker architecture

`src/index.ts` connects the tracker, Settings and Alt1 once at startup. The production entry point remains unchanged.

## Automatic gains

- `chat/chatPoll.ts` owns discovery, selection and the two 600 ms reader intervals. The dialog reader starts 300 ms after chat polling begins. Find Chat only rediscovers boxes. It never starts a second polling loop.
- `inventory/energyPoll.ts` runs independently of chat. It searches for Incandescent energy every three seconds until located, then samples only the slot every 600 ms. `inventory/energyStack.ts` matches the icon below the quantity and reads complete yellow digits at native scale. A lost icon or unreadable quantity breaks the comparison between reads. Only positive differences enter a poll transaction, using capture time without a chat history entry.
- `tracking/resourceTracker.ts` applies parsed gains to one tracker snapshot per poll. Each message retains its own timestamp and source-specific item ID. The poll commits completed gains in a finally block. Dialog gains use the same transaction with capture time.
- `tracking/processedMessages.ts` handles the short OCR overlap history and the saved gain identifiers. Keep those separate from OCR alignment state when changing chatboxes.
- Manual additions and count edits go directly to tracker data and never enter the automatic gain transaction.

## Sessions and prices

`session/sessionTracker.ts` owns the live run, heartbeat, idle deadlines and rollover, including when Settings is closed. It notifies the session view of changes and clock ticks. The view owns its selected date, sort order and rendered rows. History revisions invalidate the date selector.

`session/history.ts` handles saved records, legacy conversion, retention and merging. Combine counts and active durations before calculating rates. `session/rates.ts` uses individual item time for row rates and overall active time for Total GP/hr. The item editor uses the live rate regardless of the selected history date. `session/csvExport.ts` snapshots daily summaries before waiting for prices.

`pricing/gePrices.ts` owns the 24-hour cache, in-flight requests and storage synchronization. The session view checks price expiry even when its gathering clocks are idle.

## Settings and UI

`trackerData.ts` reads and writes tracker saves. `trackerSettings.ts` owns the active tracker preferences and persists committed changes. Color and size previews remain temporary until committed. `trackerBackup.ts` handles JSON transfer, including optional session history.

`ui/skillTabs.ts` owns tab selection controls and temporary filters. `ui/itemList.ts` groups and renders rows. `ui/itemEditor.ts` preserves drafts and focus across rebuilds and stops its previous rate timer before a new row is rendered. `ui/manualItemMenu.ts` shares menu behavior while the skill catalogs supply item metadata.
