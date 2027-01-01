# Plague's Resource Tracker

An Alt1 Toolkit app for RuneScape 3 that tracks Invention, Archaeology, Fishing and more.

The app started as a simple Mining tracker and has grown into a compact gathering companion for multiple skills. Designed to automatically track gathered resources, special rewards, and progress toward long-term goals without needing spreadsheets, notepads, calculators, or manual counting. Utilizes chat box timestamps for duplicate protection and accurate tracking.

## Features

### Resource Tracking
Tracked resources are categorized into skill tabs when the chat message or item type can be identified:

- All
- Mining
- Woodcutting
- Fishing
- Archaeology
- Invention
- Seren Spirits

### Session Tracking
- Reopening the tracker recovers recent gains still visible in chat. Keep timestamps enabled and aligned with your local clock. Only readable times from the last 12 hours qualify for recovery.
- On the first upgrade from an older version, recovery starts after the last saved session gain.
- The item editor, Session, Daily History and CSV exports share GE prices that refresh on demand after 24 hours.
- Per/hr and GP/hr use each item's gathering time, just like the item editor.
- Total GP/hr uses the full session's active time, even when item timers overlap.
- Track total value of gathered materials that have a GE value.

### Invention Tracking
Tracks Invention material messages from disassembly and Divine Blessings, including:

- Common parts
- Uncommon components
- Rare components
- Ancient components

### Goal Tracking

- Set goals for any tracked item
- Open an item to see its hourly rate and goal ETA based on time spent gathering that item this session
- Each item’s timer pauses 30 seconds after you last gathered it and resumes on the next gain. Gathering other items and receiving passive rewards won’t reset it.
- Progress bars
- Percentage completion
- Goal reached indicator
- Persistent save data

### Quality of Life

- Sort items by Recent, A-Z, or Count
- Per-item goal management
- Per-item reset and delete
- Clear tracking by selected skill tab
- Import / Export save data
- Scrollable item list
- Timestamped status updates
- Compact Alt1-friendly UI
- History window for showing tracked chat lines

### Fishing Mode
Fishing can produce duplicate chat messages when using Porters or Grace of the Elves.

The Settings panel includes a Fishing Porters toggle to switch between porter-based tracking and direct fishing-message tracking to help prevent duplicate counts.

## Requirements
- RuneScape chatbox visible on screen
- Chat timestamps must be enabled
- Sign of the Porter / Grace of the Elves is recommended for Mining and accurate Woodcutting tracking

## Installation

Source: https://github.com/plaguedplatypus/PlaguesResourceTracking

1. Open the app URL in Alt1:

   alt1://addapp/https://plaguedplatypus.github.io/PlaguesResourceTracking/appconfig.json

2. Allow:
   - View Screen
   - Get Game State
   - Show Overlay

3. Select the desired chatbox if prompted.
4. Start gathering.

## Limitations

- The app can only track resources that produce readable chatbox messages.
- Some resources go directly to inventory without a chat message and cannot be tracked automatically.
- Mining is only trackable when using Porters or Grace of the Elves.
- Some Woodcutting resources may be approximate when gathered directly to inventory without porter messages.
- Farming, herbs, Herblore, and general loot tracking are not currently supported though may still appear in the "ALL" tab.


