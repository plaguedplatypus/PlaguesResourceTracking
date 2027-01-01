// Persist session snapshots, migrate legacy activity and aggregate retained days.
import { getUpdateId } from "../tracking/SkillTracker";
import type { HistoryDays } from "../trackerData";

export type ItemUpdate = {
  item: string;
  amount: number;
  skill?: string;
  source?: string;
  storageId?: string;
  passive?: boolean;
};

export type Item = {
  count: number;
  // Older history only recorded the active time of the whole session.
  activeMs?: number;
  lastUpdated: number;
  displayName: string;
  skill?: string;
  source?: string;
};

export type RunItem = Item & {
  interval?: { startedAt: number; passive: boolean };
};

export type Summary = {
  activeMs: number;
  items: Record<string, Item>;
};

export type Run = {
  startedAt: number;
  lastGainAt: number;
  seenAt?: number;
  activeMs: number;
  items: Record<string, RunItem>;
  endedAt?: number;
};

export type Activity = {
  version: 2;
  days: Record<string, Summary>;
  run?: Run;
  lastRun?: Run;
};

const appName = "ResourceTracker";
const sessionId = appName + "_Session";
let saveWarningShown = false;

// Accumulate a gain and return its source-specific tracking ID.
export function addItem(items: Record<string, Item>, update: ItemUpdate, now: number): string {
  const id = getUpdateId(update);
  const item = items[id] ?? {
    count: 0,
    lastUpdated: now,
    displayName: update.item,
  };
  item.count += update.amount;
  item.lastUpdated = Math.max(item.lastUpdated, now);
  item.displayName = update.item;
  if (update.skill) item.skill = update.skill;
  if (update.source) item.source = update.source;
  items[id] = item;
  return id;
}

// Use the local calendar date as the daily history key.
export function dayKey(time: number): string {
  const date = new Date(time);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

// Find the next local midnight, accounting for daylight saving.
export function nextDay(time: number): number {
  const date = new Date(time);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime();
}

// Recheck retention on load, date changes, imports and retention changes.
export function trimHistory(activity: Activity, daysKept: HistoryDays, today: string): boolean {
  let changed = false;
  let first: string | undefined;
  if (daysKept !== "forever") {
    const cutoff = new Date();
    cutoff.setHours(0, 0, 0, 0);
    cutoff.setDate(cutoff.getDate() - daysKept + 1);
    first = dayKey(cutoff.getTime());
  }
  for (const date of Object.keys(activity.days)) {
    if ((first && date < first) || date > today) {
      delete activity.days[date];
      changed = true;
    }
  }
  if (first && activity.lastRun && dayKey(activity.lastRun.startedAt) < first) {
    activity.lastRun = undefined;
    changed = true;
  }
  return changed;
}

// Combine counts and durations before calculating rates for items gathered in multiple runs.
export function mergeRun(day: Summary, run: Summary): void {
  for (const [id, item] of Object.entries(run.items)) {
    const previous = day.items[id];
    if (!previous) {
      day.items[id] = item;
      continue;
    }
    day.items[id] = {
      ...(item.lastUpdated >= previous.lastUpdated ? item : previous),
      count: previous.count + item.count,
      activeMs: (previous.activeMs ?? day.activeMs) + (item.activeMs ?? run.activeMs),
    };
  }
  day.activeMs += run.activeMs;
}

// Restore current or legacy activity from local storage.
export function loadActivity(): Activity {
  const raw = localStorage.getItem(sessionId);
  if (!raw) return { version: 2, days: {} };
  try {
    const value = JSON.parse(raw) as unknown;
    const saved = parseActivity(value);
    if (saved) return saved;
    const legacy = value as {
      startedAt?: number;
      activeMs?: number;
      items?: Record<string, Item>;
      events?: Array<ItemUpdate & { timestamp: number }>;
    };
    if (isMs(legacy.startedAt) && isMs(legacy.activeMs)
      && legacy.items && typeof legacy.items === "object") {
      const items: Record<string, Item> = {};
      for (const [id, item] of Object.entries(legacy.items)) {
        if (isItem(item)) items[id] = item;
      }
      const lastGainAt = Math.max(
        legacy.startedAt,
        ...Object.values(items).map((item) => item.lastUpdated),
      );
      const run: Run = {
        startedAt: legacy.startedAt,
        lastGainAt,
        endedAt: legacy.startedAt + legacy.activeMs,
        activeMs: legacy.activeMs,
        items,
      };
      const days: Record<string, Summary> = {};
      if (Array.isArray(legacy.events) && legacy.events.length > 0) {
        for (const event of legacy.events) {
          if (!event || !isMs(event.timestamp) || typeof event.item !== "string"
            || !Number.isSafeInteger(event.amount) || event.amount <= 0) continue;
          const date = dayKey(event.timestamp);
          const day = days[date] ?? { activeMs: 0, items: {} };
          addItem(day.items, event, event.timestamp);
          days[date] = day;
        }
      } else {
        days[dayKey(legacy.startedAt)] = {
          activeMs: legacy.activeMs,
          items: { ...items },
        };
      }
      return {
        version: 2,
        days,
        lastRun: run,
      };
    }
  } catch {
    // A damaged local save should not stop tracking.
  }
  return { version: 2, days: {} };
}

// Validate imported and saved version 2 activity.
export function parseActivity(value: unknown): Activity | null {
  if (!value || typeof value !== "object") return null;
  const saved = value as Partial<Activity>;
  if (saved.version !== 2 || !saved.days || typeof saved.days !== "object") return null;
  const days: Record<string, Summary> = {};
  for (const [date, summary] of Object.entries(saved.days)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const parsed = parseSummary(summary);
    if (parsed) days[date] = parsed;
  }
  return {
    version: 2,
    days,
    run: parseRun(saved.run) ?? undefined,
    lastRun: parseRun(saved.lastRun) ?? undefined,
  };
}

// Freeze older rates against the saved day's duration before later runs add more time.
function parseSummary(value: unknown): Summary | null {
  if (!value || typeof value !== "object") return null;
  const summary = value as Summary;
  if (!isMs(summary.activeMs)
    || !summary.items || typeof summary.items !== "object") return null;
  const items: Record<string, Item> = {};
  for (const [id, item] of Object.entries(summary.items)) {
    if (isItem(item)) items[id] = { ...item, activeMs: item.activeMs ?? summary.activeMs };
  }
  return { activeMs: summary.activeMs, items };
}

// Validate saved intervals before recovering a live run from storage or an import.
function parseRun(value: unknown): Run | null {
  if (!value || typeof value !== "object") return null;
  const run = value as Run;
  if (!isMs(run.startedAt) || !isMs(run.lastGainAt) || !isMs(run.activeMs)
    || (run.seenAt !== undefined && !isMs(run.seenAt))
    || (run.endedAt !== undefined && !isMs(run.endedAt))
    || !run.items || typeof run.items !== "object") return null;
  const items: Record<string, RunItem> = {};
  for (const [id, item] of Object.entries(run.items)) {
    if (!isItem(item)) continue;
    const interval = item.interval;
    if (interval !== undefined && (!interval || !isMs(interval.startedAt)
      || interval.startedAt < run.startedAt || interval.startedAt > run.lastGainAt
      || typeof interval.passive !== "boolean")) return null;
    items[id] = item;
  }
  return { ...run, items };
}

// Accept finite, nonnegative durations and timestamps.
function isMs(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

// Item timing is optional for records saved before individual timers were stored.
function isItem(value: unknown): value is Item {
  if (!value || typeof value !== "object") return false;
  const item = value as Item;
  return Number.isSafeInteger(item.count) && item.count >= 0
    && (item.activeMs === undefined || isMs(item.activeMs))
    && isMs(item.lastUpdated) && typeof item.displayName === "string"
    && (item.skill === undefined || typeof item.skill === "string")
    && (item.source === undefined || typeof item.source === "string");
}

// Persist the current run and retained daily history together.
export function saveActivity(activity: Activity): void {
  try {
    localStorage.setItem(sessionId, JSON.stringify(activity));
    saveWarningShown = false;
  } catch (error) {
    if (!saveWarningShown) {
      console.warn("Activity save failed", error);
      saveWarningShown = true;
    }
  }
}
