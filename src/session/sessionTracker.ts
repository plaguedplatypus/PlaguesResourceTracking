// Own the active run, idle deadlines and daily snapshots independently of the popup.
import { ensurePriceForItem } from "../pricing/gePrices";
import { getItemRate } from "./rates";
import {
  addItem, dayKey, nextDay, loadActivity, mergeRun, parseActivity, saveActivity, trimHistory,
  type ItemUpdate, type Item, type RunItem, type Summary, type Run, type Activity,
} from "./history";
import { getSaveData, historyDaysDefault, normalizeHistoryDays, saveSetting, type HistoryDays } from "../trackerData";

export type SessionStatus = "idle" | "running" | "paused" | "ended";

// One message can award multiple items at the same instant.
export type SessionGain = { updates: ItemUpdate[]; timestamp: number };

// Count up to 30 seconds of active time after a gain.
// End the run after 30 minutes without a gain or at local midnight.
const activeGapMs = 30 * 1000;
const runGapMs = 30 * 60 * 1000;
const heartbeatMs = 5 * 1000;
let daysKept = getSaveData().historyDays ?? historyDaysDefault;

let activity = loadActivity();
let retainedDay = "";

let historyRevision = 0;
let notify: ((reason: "tick" | "change") => void) | undefined;

// Connect the single session view to changes and the existing heartbeat.
export function onSessionChange(refresh: typeof notify): void {
  notify = refresh;
}

// Invalidate date menus only when available dates may have changed.
export function getHistoryRevision(): number {
  return historyRevision;
}

// Return saved dates without exposing mutable activity.
export function savedDates(): string[] {
  return Object.keys(activity.days);
}

// Check whether a selected historical date still exists.
export function hasDay(date: string): boolean {
  return Boolean(activity.days[date]);
}

// Report the current start time for the session header.
export function sessionStartedAt(): number | undefined {
  return getSessionRun()?.startedAt;
}

// Supply a cheap clock comparison before building a table snapshot.
export function currentActiveMs(now: number): number {
  return activity.run ? getActiveMs(activity.run, now) : 0;
}

// Snapshot the live run for display without advancing any timer.
export function currentSummary(): Summary {
  const run = getSessionRun();
  return run ? getRun(run) : { activeMs: 0, items: {} };
}

// Freeze export rows before any asynchronous price lookups.
export function dailySnapshots() {
  if (settle(Date.now())) saveActivity(activity);
  const today = dayKey(Date.now());
  const dates = new Set(Object.keys(activity.days));
  if (activity.run) dates.add(today);
  return Array.from(dates).sort().reverse().map(date => ({ date, summary: getDay(date) }));
}

// Refresh daily retention when settings or the calendar change.
function trimDays(today = dayKey(Date.now())): boolean {
  retainedDay = today;
  historyRevision++;
  return trimHistory(activity, daysKept, today);
}

if (activity.run) {
  const lastSeen = activity.run.seenAt ?? activity.run.lastGainAt;
  finishRun(Math.min(Date.now(), lastSeen + heartbeatMs));
}
settle(Date.now());
saveActivity(activity);
window.setInterval(() => {
  const now = Date.now();
  let changed = settle(now);
  if (activity.run && now - (activity.run.seenAt ?? activity.run.lastGainAt) >= heartbeatMs) {
    activity.run.seenAt = now;
    changed = true;
  }
  if (changed) saveActivity(activity);
  notify?.("tick");
}, 1000);
window.addEventListener("pagehide", () => {
  if (!activity.run) return;
  finishRun(Date.now());
  trimDays();
  saveActivity(activity);
});

// Report the live idle state or the last completed session.
export function getSessionStatus(): SessionStatus {
  const run = activity.run;
  if (run) {
    return Date.now() - run.lastGainAt < activeGapMs ? "running" : "paused";
  }
  return hasSession() ? "ended" : "idle";
}

// Read the configured history retention.
export function getHistoryDays(): HistoryDays {
  return daysKept;
}

// Persist retention changes and immediately prune expired days.
export function setHistoryDays(value: HistoryDays): void {
  const days = normalizeHistoryDays(value);
  if (days === daysKept) return;
  daysKept = days;
  saveSetting("historyDays", days);
  if (trimDays()) saveActivity(activity);
  notify?.("change");
}

// Check whether the tracker has any run or history.
export function hasSession(): boolean {
  return Boolean(activity.run || activity.lastRun || Object.keys(activity.days).length);
}

// Check whether there are items to export.
export function hasSessionData(): boolean {
  return Object.values(activity.days).some((day) => Object.keys(day.items).length > 0)
    || Boolean(activity.run && Object.keys(activity.run.items).length > 0);
}

// Clear the current run, its item rates and saved history.
export function clearSession(): void {
  activity = { version: 2, days: {} };
  historyRevision++;
  saveActivity(activity);
  notify?.("change");
}

// Settle elapsed deadlines and return a detached backup.
export function getActivityExport(): Activity {
  if (settle(Date.now())) saveActivity(activity);
  return JSON.parse(JSON.stringify(activity)) as Activity;
}

// Replace session history without carrying live gathering times into the import.
export function importActivity(value: unknown, days: HistoryDays): void {
  const imported = parseActivity(value);
  if (!imported) throw new Error("Invalid activity data");
  daysKept = normalizeHistoryDays(days);
  activity = imported;
  if (activity.run) {
    const lastSeen = activity.run.seenAt ?? activity.run.lastGainAt;
    finishRun(Math.min(Date.now(), lastSeen + heartbeatMs));
  }
  trimDays();
  saveActivity(activity);
  notify?.("change");
}

// Provide a conservative upgrade boundary for saves predating message identities.
export function getLastCompletedGain(): number {
  return activity.lastRun?.lastGainAt ?? 0;
}

// Replay recovered messages in time order, then persist and render the whole poll once.
export function recordSession(gains: SessionGain[]): void {
  if (!gains.length) return;
  const names = new Set<string>();
  gains.sort((a, b) => a.timestamp - b.timestamp);
  for (const { updates, timestamp } of gains) {
    for (const update of updates) names.add(update.item);
    settle(timestamp);
    // An older line from another box must not reopen or extend a finished session.
    if (timestamp < (activity.lastRun?.endedAt ?? 0) ||
        (activity.run && dayKey(timestamp) < dayKey(activity.run.startedAt))) {
      const date = dayKey(timestamp);
      const day = activity.days[date] ??= { activeMs: 0, items: {} };
      addLateGains(day.items, updates, timestamp);
      historyRevision++;
      continue;
    }
    const run = activity.run ??= {
      startedAt: timestamp, lastGainAt: timestamp, seenAt: timestamp, activeMs: 0, items: {},
    };
    if (timestamp < run.lastGainAt) addLateGains(run.items, updates, timestamp);
    else recordRunGains(run, updates, timestamp);
  }
  // A recovered batch can end before midnight or the idle cutoff.
  const now = Date.now();
  settle(now);
  if (activity.run) activity.run.seenAt = now;
  for (const name of names) void ensurePriceForItem(name);
  saveActivity(activity);
  notify?.("change");
}

// Count delayed messages without rewinding a clock or inventing time for a closed interval.
function addLateGains(items: Record<string, Item>, updates: ItemUpdate[], timestamp: number): void {
  for (const update of updates) {
    const id = addItem(items, update, timestamp);
    items[id].activeMs ??= 0;
  }
}

// A reward can arrive between catches, so each interval has its own idle deadline.
function getItemActiveMs(item: RunItem, now: number): number {
  const startedAt = item.interval?.startedAt;
  const elapsedMs = startedAt === undefined ? 0 : Math.max(0, Math.min(now - startedAt, activeGapMs));
  return (item.activeMs ?? 0) + elapsedMs;
}

// Only a gathering gain can renew an item's gathering interval.
function isGatheringGain(update: ItemUpdate): boolean {
  return !update.passive && update.skill !== "seren" && update.skill !== "other";
}

// Keep session totals inclusive while timing gathering independently of passive rewards.
function recordRunGains(run: Run, updates: ItemUpdate[], now: number): void {
  run.activeMs = getActiveMs(run, now);
  run.lastGainAt = now;
  run.seenAt = now;

  // Settle only the item gained. Other items keep their own 30-second windows.
  for (const update of updates) {
    const id = addItem(run.items, update, now);
    const item = run.items[id];
    const passive = !isGatheringGain(update);
    // A bonus of the resource being gathered must not restart its idle clock.
    if (passive && item.interval && !item.interval.passive) continue;
    item.activeMs = getItemActiveMs(item, now);
    item.interval = { startedAt: now, passive };
  }
}

// Close expired runs and check retention. The caller saves any changes with its batch.
function settle(now: number): boolean {
  const run = activity.run;
  if (run) {
    const end = Math.min(run.lastGainAt + runGapMs, nextDay(run.startedAt));
    if (now >= end) {
      finishRun(end);
      trimDays();
      return true;
    }
  }
  // Replaying yesterday's messages must never trim today's saved history.
  const today = dayKey(Date.now());
  return today !== retainedDay && trimDays(today);
}

// Include at most the idle allowance after the latest gain.
function getActiveMs(run: Run, now: number): number {
  if (run.endedAt !== undefined) return run.activeMs;
  return run.activeMs + Math.max(0, Math.min(now - run.lastGainAt, activeGapMs));
}

// Snapshot each interval at the same instant without advancing live timers on reads.
function getRun(run: Run, now = Date.now()): Summary {
  const end = run.endedAt ?? Math.min(now, run.lastGainAt + runGapMs, nextDay(run.startedAt));
  const activeMs = getActiveMs(run, end);
  const items: Record<string, Item> = {};
  for (const [id, item] of Object.entries(run.items)) {
    const { interval, ...snapshot } = item;
    snapshot.activeMs = interval ? getItemActiveMs(item, end) : item.activeMs ?? activeMs;
    items[id] = snapshot;
  }
  return { activeMs, items };
}

// Freeze the item intervals before saving the completed run and its daily totals.
function finishRun(now: number): void {
  const run = activity.run;
  if (!run) return;
  const end = Math.max(run.startedAt, Math.min(now, run.lastGainAt + runGapMs, nextDay(run.startedAt)));
  const summary = getRun(run, end);
  const date = dayKey(run.startedAt);
  const day = activity.days[date] ?? { activeMs: 0, items: {} };
  mergeRun(day, summary);
  activity.days[date] = day;
  activity.lastRun = { ...run, ...summary, endedAt: end };
  activity.run = undefined;
}

// Reuse the live table's snapshot so both tables reflect the same instant.
export function getDay(date: string, liveSummary?: Summary): Summary {
  const saved = activity.days[date];
  const result: Summary = {
    activeMs: saved?.activeMs ?? 0,
    items: { ...saved?.items },
  };
  const run = activity.run;
  if (run && dayKey(run.startedAt) === date) mergeRun(result, liveSummary ?? getRun(run));
  return result;
}

// Only expose a run belonging to today.
function getSessionRun(): Run | undefined {
  const run = activity.run;
  return run && dayKey(run.startedAt) === dayKey(Date.now()) ? run : undefined;
}

// The editor always follows the live session, independent of the selected history date.
export function getCurrentItemRate(itemId: string): number | null {
  const item = getSessionRun()?.items[itemId];
  if (!item?.count) return null;
  return getItemRate(item.count, getItemActiveMs(item, Date.now()));
}
