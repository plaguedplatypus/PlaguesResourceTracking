// Owns session timing, daily history, and the price cache used by session totals and exports.
import { getUpdateId } from "../tracking/SkillTracker";
import { getSaveData, historyDaysDefault, normalizeHistoryDays, saveSetting, type HistoryDays } from "../trackerData";
import "./session.css";

export type SessionStatus = "idle" | "running" | "paused" | "ended";

// One message can award multiple items at the same instant.
export type SessionGain = { updates: ItemUpdate[]; timestamp: number };

type ItemUpdate = {
  item: string;
  amount: number;
  skill?: string;
  source?: string;
  storageId?: string;
  passive?: boolean;
};

type Item = {
  count: number;
  // Older history only recorded the active time of the whole session.
  activeMs?: number;
  lastUpdated: number;
  displayName: string;
  skill?: string;
  source?: string;
};

type RunItem = Item & {
  interval?: { startedAt: number; passive: boolean };
};

type Summary = {
  activeMs: number;
  items: Record<string, Item>;
};

type Run = {
  startedAt: number;
  lastGainAt: number;
  seenAt?: number;
  activeMs: number;
  items: Record<string, RunItem>;
  endedAt?: number;
};

type Activity = {
  version: 2;
  days: Record<string, Summary>;
  run?: Run;
  lastRun?: Run;
};

type CacheItem = {
  price: number | null;
  checkedAt: number;
};

type LatestResponse = Record<string, { price?: number }>;
type View = "run" | "daily";
type SortField = "item" | "count" | "perHour" | "value" | "gpHour";
type SortTable = "run" | "today" | "daily";
type Sort = { field: SortField; direction: "asc" | "desc" };

const appName = "ResourceTracker";
const sessionId = appName + "_Session";
const priceCacheId = appName + "_PriceCache";
const priceCacheDurationMs = 24 * 60 * 60 * 1000;
// Count up to 30 seconds of active time after a gain.
// End the run after 30 minutes without a gain or at local midnight.
const activeGapMs = 30 * 1000;
const runGapMs = 30 * 60 * 1000;
const heartbeatMs = 5 * 1000;
const msPerHour = 60 * 60 * 1000;
let daysKept = getSaveData().historyDays ?? historyDaysDefault;

let activity = loadActivity();
let sessionRoot: HTMLElement | null = null;
let retainedDay = "";
let datesChanged = true;
let renderedActiveMs = -1;
let nextPriceExpiry = Infinity;
let priceCache = loadPriceCache();
let view: View = "run";
let selectedDay = dayKey(Date.now());
let followToday = true;
const itemNames = new Intl.Collator(undefined, { sensitivity: "base" });
const sorts: Partial<Record<SortTable, Sort>> = {};
let saveWarningShown = false;

const pendingPrices = new Map<string, Promise<void>>();

// Other tracker windows can replace or clear the shared price cache.
window.addEventListener("storage", (event) => {
  if (event.key !== priceCacheId && event.key !== null) return;
  priceCache = loadPriceCache();
  refreshSession();
});

if (activity.run) {
  const lastSeen = activity.run.seenAt ?? activity.run.lastGainAt;
  finishRun(Math.min(Date.now(), lastSeen + heartbeatMs));
}
settle(Date.now());
saveActivity();
window.setInterval(() => {
  const now = Date.now();
  let changed = settle(now);
  if (activity.run && now - (activity.run.seenAt ?? activity.run.lastGainAt) >= heartbeatMs) {
    activity.run.seenAt = now;
    changed = true;
  }
  if (changed) saveActivity();
  refreshSession("tick");
}, 1000);
window.addEventListener("pagehide", () => {
  if (!activity.run) return;
  finishRun(Date.now());
  trimDays();
  saveActivity();
});

export function getSessionStatus(): SessionStatus {
  const run = activity.run;
  if (run) {
    return Date.now() - run.lastGainAt < activeGapMs ? "running" : "paused";
  }
  return hasSession() ? "ended" : "idle";
}

export function getHistoryDays(): HistoryDays {
  return daysKept;
}

export function setHistoryDays(value: HistoryDays): void {
  const days = normalizeHistoryDays(value);
  if (days === daysKept) return;
  daysKept = days;
  saveSetting("historyDays", days);
  if (trimDays()) saveActivity();
  refreshSession();
}

export function hasSession(): boolean {
  return Boolean(activity.run || activity.lastRun || Object.keys(activity.days).length);
}

export function hasSessionData(): boolean {
  return Object.values(activity.days).some((day) => Object.keys(day.items).length > 0)
    || Boolean(activity.run && Object.keys(activity.run.items).length > 0);
}

// Clear the current run, its item rates and saved history.
export function clearSession(): void {
  activity = { version: 2, days: {} };
  datesChanged = true;
  saveActivity();
  refreshSession();
}

export function getActivityExport(): Activity {
  if (settle(Date.now())) saveActivity();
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
  saveActivity();
  refreshSession();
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
      datesChanged = true;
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
  saveActivity();
  refreshSession();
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

// Reuse the popup shell when switching back to the Session page.
export function mountSession(host: HTMLElement): void {
  if (sessionRoot?.parentElement !== host) {
    host.innerHTML = renderShellHtml();
    sessionRoot = host.querySelector("#session-root");
    datesChanged = true;
    bindSessionEvents(sessionRoot);
  }

  void ensurePrices();
  refreshSession();
}

// Export the same daily item rates as the table, retaining the day's active_seconds column.
export async function exportSessionCsv(): Promise<void> {
  if (settle(Date.now())) saveActivity();
  if (!hasSessionData()) return;

  const rows: Array<Array<string | number>> = [[
    "date", "item", "skill", "source", "count", "active_seconds",
    "per_hour", "unit_price",
    "value", "gp_per_hour",
  ]];

  const today = dayKey(Date.now());
  const dates = new Set(Object.keys(activity.days));
  if (activity.run) dates.add(today);

  // Snapshot all days before awaiting any missing prices so new gains cannot change this export.
  const summaries = Array.from(dates).sort().reverse().map(date => ({ date, summary: getDay(date) }));
  for (const { date, summary } of summaries) {
    for (const item of Object.values(summary.items)) {
      if (getCachedPrice(item.displayName) === undefined) await ensurePriceForItem(item.displayName);
      const { price, value, perHour, gpHour } = getItemMetrics(item, summary);
      rows.push([
        date,
        titleCase(item.displayName),
        item.skill ?? "",
        item.source ?? "",
        item.count,
        Math.round(summary.activeMs / 1000),
        perHour === null ? "" : roundCsv(perHour),
        typeof price === "number" ? price : "",
        value ?? "",
        gpHour === null ? "" : roundCsv(gpHour),
      ]);
    }
  }

  const csv = rows.map((row) => row.map(escapeCsv).join(",")).join("\r\n") + "\r\n";
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "Resource-Tracker-daily-" + today + ".csv";
  link.click();
  URL.revokeObjectURL(url);
}

// Accumulate a gain and return its source-specific tracking ID.
function addItem(items: Record<string, Item>, update: ItemUpdate, now: number): string {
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

function dayKey(time: number): string {
  const date = new Date(time);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function nextDay(time: number): number {
  const date = new Date(time);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime();
}

// Recheck retention on load, date changes, imports and retention changes.
function trimDays(today = dayKey(Date.now())): boolean {
  retainedDay = today;
  datesChanged = true;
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

// Combine counts and durations before calculating rates for items gathered in multiple runs.
function mergeRun(day: Summary, run: Summary): void {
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
function getDay(date: string, liveSummary?: Summary): Summary {
  const saved = activity.days[date];
  const result: Summary = {
    activeMs: saved?.activeMs ?? 0,
    items: { ...saved?.items },
  };
  const run = activity.run;
  if (run && dayKey(run.startedAt) === date) mergeRun(result, liveSummary ?? getRun(run));
  return result;
}

function getShown(): Summary {
  if (view === "daily") {
    if (followToday) selectedDay = dayKey(Date.now());
    if (selectedDay !== dayKey(Date.now()) && !activity.days[selectedDay]) {
      selectedDay = dayKey(Date.now());
      followToday = true;
    }
    return getDay(selectedDay);
  }
  const run = getSessionRun();
  return run ? getRun(run) : { activeMs: 0, items: {} };
}

function getSessionRun(): Run | undefined {
  const run = activity.run;
  return run && dayKey(run.startedAt) === dayKey(Date.now()) ? run : undefined;
}

// Use unrounded rates for the editor's ETA, sorting and value calculations.
function getItemRate(count: number, activeMs: number): number | null {
  return activeMs > 0 ? count * msPerHour / activeMs : null;
}

// The editor always follows the live session, independent of the selected history date.
export function getCurrentItemRate(itemId: string): number | null {
  const item = getSessionRun()?.items[itemId];
  if (!item?.count) return null;
  return getItemRate(item.count, getItemActiveMs(item, Date.now()));
}

// Legacy rows without item timing retain the day's active time as their denominator.
function getItemMetrics(item: Item, summary: Summary) {
  const price = getCachedPrice(item.displayName);
  const value = typeof price === "number" ? price * item.count : null;
  const perHour = getItemRate(item.count, item.activeMs ?? summary.activeMs);
  const gpHour = typeof price === "number" && perHour !== null ? price * perHour : null;
  return { item, price, value, perHour, gpHour };
}

// Render the selected summary and the current day's totals when the session tab is open.
function refreshSession(reason: "tick" | "change" = "change"): void {
  const root = sessionRoot;
  const viewWindow = root?.ownerDocument.defaultView;
  if (!root?.isConnected || !viewWindow || viewWindow.closed) {
    sessionRoot = null;
    return;
  }

  if (root.closest("[hidden]")) return;

  // A clock tick cannot change completed history or a fully paused run.
  const now = Date.now();
  const live = view === "run" || followToday;
  const activeMs = live && activity.run ? getActiveMs(activity.run, now) : 0;
  const pricesExpired = now >= nextPriceExpiry;
  const timeOnly = reason === "tick" && !datesChanged && !pricesExpired;
  if (timeOnly && activeMs === renderedActiveMs) return;
  if (pricesExpired) void ensurePrices();
  renderedActiveMs = activeMs;
  nextPriceExpiry = Infinity;
  const doc = root.ownerDocument;
  const summary = getShown();
  if (timeOnly) {
    setText(doc, "session-active-time", formatElapsed(summary.activeMs));
    if (view === "run") setText(doc, "session-status", getSessionStatus() === "running" ? "Active" : "Idle");
  } else {
    updateChrome(doc, summary);
  }
  updateTotals(doc, summary);
  updateRows(doc, summary, "session-items", timeOnly);
  if (view === "run") {
    const today = getDay(dayKey(Date.now()), summary);
    if (!timeOnly) {
      const total = getTotal(today);
      setText(doc, "session-today-total-value", total.loading ? "..." : formatGp(total.value));
    }
    setText(doc, "session-today-active-time", formatElapsed(today.activeMs));
    updateRows(doc, today, "session-today-items", timeOnly);
  }
}

function bindSessionEvents(root: HTMLElement | null): void {
  if (!root) return;

  root.querySelectorAll<HTMLButtonElement>(".session-view").forEach((button) => {
    button.addEventListener("click", () => {
      view = button.dataset.view === "daily" ? "daily" : "run";
      void ensurePrices();
      refreshSession();
    });
  });
  root.querySelector("#session-day")?.addEventListener("change", (event) => {
    selectedDay = (event.target as HTMLSelectElement).value;
    followToday = selectedDay === dayKey(Date.now());
    void ensurePrices();
    refreshSession();
  });
  root.querySelectorAll<HTMLButtonElement>(".session-sort-button").forEach((button) => {
    button.addEventListener("click", () => {
      const table = button.closest("table") as HTMLTableElement;
      const name: SortTable = table.id === "session-today-items-table"
        ? "today" : view === "daily" ? "daily" : "run";
      const field = button.dataset.field as SortField;
      const current = sorts[name];
      sorts[name] = {
        field,
        direction: current?.field === field
          ? current.direction === "asc" ? "desc" : "asc"
          : field === "item" ? "asc" : "desc",
      };
      refreshSession();
    });
  });
}

// Rebuild the grouped history menu only when its available dates may have changed.
function updateChrome(doc: Document, summary: Summary): void {
  const today = dayKey(Date.now());
  const selector = doc.getElementById("session-day") as HTMLSelectElement;
  if (datesChanged) {
    datesChanged = false;
    const options = Array.from(new Set([today, ...Object.keys(activity.days)])).sort().reverse();
    if (!options.includes(selectedDay)) followToday = true;
    if (followToday) selectedDay = today;
    selector.replaceChildren();
    let month = "";
    let group: HTMLOptGroupElement;
    for (const date of options) {
      if (date.slice(0, 7) !== month) {
        month = date.slice(0, 7);
        const [year, number] = month.split("-").map(Number);
        group = doc.createElement("optgroup");
        group.label = new Date(year, number - 1).toLocaleDateString("en-US", {
          month: "long",
          year: "numeric",
        });
        selector.append(group);
      }
      const label = date === today ? "Today · " + formatDate(date) : formatDate(date);
      group!.append(new Option(label, date));
    }
  }
  if (selector.value !== selectedDay) selector.value = selectedDay;
  (doc.getElementById("session-day-row") as HTMLElement).hidden = view !== "daily";
  (doc.getElementById("session-today-section") as HTMLElement).hidden = view !== "run";
  doc.querySelectorAll<HTMLButtonElement>(".session-view").forEach((button) => {
    const active = button.dataset.view === view;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  });

  const run = getSessionRun();
  const started = view === "run" && run
    ? new Date(run.startedAt).toLocaleTimeString("en-US", { hour12: false })
    : "—";
  const status = view === "daily"
    ? selectedDay === today ? "Today" : "Complete"
    : getSessionStatus() === "running" ? "Active"
    : run ? "Idle" : "Waiting for a gain";
  setText(doc, "session-started", started);
  setText(doc, "session-status", status);
  (doc.getElementById("session-started-row") as HTMLElement).hidden = view === "daily";
  (doc.getElementById("session-status-row") as HTMLElement).hidden = view === "daily";
  setText(doc, "session-active-time", formatElapsed(summary.activeMs));
  setText(doc, "session-items-title", view === "daily" ? "Daily Summary:" : "Active Session");
  setText(doc, "session-items-empty", view === "daily"
    ? "Nothing tracked on this day."
    : "Nothing tracked in this session.");
  setText(doc, "session-today-items-empty", "Nothing tracked today.");
  (doc.getElementById("session-run-note") as HTMLElement).hidden = view !== "run";
}

function formatDate(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

function getTotal(summary: Summary) {
  let value = 0;
  let loading = false;
  for (const item of Object.values(summary.items)) {
    const price = getCachedPrice(item.displayName);
    if (price === undefined) loading = true;
    if (typeof price === "number") value += item.count * price;
  }
  return { value, loading };
}

// Item timers overlap, so total GP/hr uses the full summary's active time.
function updateTotals(doc: Document, summary: Summary): void {
  const hours = summary.activeMs / msPerHour;
  const total = getTotal(summary);
  setText(doc, "session-total-value", total.loading ? "..." : formatGp(total.value));
  setText(doc, "session-total-gp-hour", total.loading ? "..." : hours > 0 ? formatGp(total.value / hours) : "—");
}

// Sort by the same item rates shown in the session and daily tables.
function updateRows(doc: Document, summary: Summary, id: string, timeOnly: boolean): void {
  const table = doc.getElementById(`${id}-table`) as HTMLTableElement;
  const body = doc.getElementById(`${id}-body`) as HTMLTableSectionElement;
  const name: SortTable = id === "session-today-items"
    ? "today" : view === "daily" ? "daily" : "run";
  const sort = sorts[name];
  // Only rate-based sorts can move rows between gains or price updates.
  if (timeOnly && sort?.field !== "perHour" && sort?.field !== "gpHour") {
    for (const row of body.rows) {
      const item = summary.items[row.dataset.item!];
      const { perHour, gpHour } = getItemMetrics(item, summary);
      updateRateCells(row, perHour, gpHour);
    }
    return;
  }
  table.querySelectorAll<HTMLTableCellElement>("th").forEach((header) => {
    const field = header.querySelector<HTMLButtonElement>(".session-sort-button")?.dataset.field;
    header.setAttribute("aria-sort", sort && sort.field === field
      ? sort.direction === "asc" ? "ascending" : "descending" : "none");
  });

  const items = Object.entries(summary.items).map(([id, item]) => ({ id, ...getItemMetrics(item, summary) }));
  if (sort) {
    const metric = (entry: typeof items[number]) => {
      if (sort.field === "count") return entry.item.count;
      if (sort.field === "perHour") return entry.perHour;
      if (sort.field === "value") return entry.value;
      return entry.gpHour;
    };
    items.sort((a, b) => {
      const byName = itemNames.compare(a.item.displayName, b.item.displayName);
      if (sort.field === "item") return (sort.direction === "asc" ? 1 : -1) * byName;
      const first = metric(a);
      const second = metric(b);
      if (first === null) return second === null ? byName : 1;
      if (second === null) return -1;
      return (sort.direction === "asc" ? 1 : -1) * (first - second) || byName;
    });
  } else {
    items.sort((a, b) => b.item.lastUpdated - a.item.lastUpdated);
  }
  // Reuse row positions across updates and sorts so unchanged cells stay intact.
  while (body.rows.length > items.length) body.deleteRow(-1);
  items.forEach(({ id, item, price, value, perHour, gpHour }, position) => {
    const row = body.rows[position] ?? body.insertRow();
    if (!row.cells.length) {
      row.insertCell();
      for (let i = 1; i < 5; i++) row.insertCell().className = "number";
    }
    if (row.dataset.item !== id) row.dataset.item = id;
    const name = titleCase(item.displayName);
    if (row.cells[0].title !== name) row.cells[0].title = name;
    updateCell(row.cells[0], name);
    updateCell(row.cells[1], item.count.toLocaleString());
    updateCell(row.cells[3], formatPriceValue(price, value));
    updateRateCells(row, perHour, gpHour);
  });
  table.hidden = items.length === 0;
  (doc.getElementById(`${id}-empty`) as HTMLElement).hidden = items.length > 0;
}

// Avoid replacing text nodes when a formatted value has not changed.
function updateCell(cell: HTMLTableCellElement, text: string): void {
  if (cell.textContent !== text) cell.textContent = text;
}

// Update the two columns affected by ticking item timers.
function updateRateCells(row: HTMLTableRowElement, perHour: number | null, gpHour: number | null): void {
  updateCell(row.cells[2], perHour !== null ? formatPerHour(perHour) : "—");
  updateCell(row.cells[4], formatGpPerHour(gpHour));
}

// Build an empty table with the shared session column layout.
function renderItemTable(id: string, empty: string): string {
  return `
    <div id="${id}-empty" class="session-empty">${empty}</div>
    <table id="${id}-table" hidden>
      <thead><tr>
        <th class="session-item-name"><button class="session-sort-button" type="button" data-field="item">Item</button></th>
        <th class="session-number"><button class="session-sort-button" type="button" data-field="count">Count</button></th>
        <th class="session-number"><button class="session-sort-button" type="button" data-field="perHour">Per/hr</button></th>
        <th class="session-number"><button class="session-sort-button" type="button" data-field="value">Value</button></th>
        <th class="session-number"><button class="session-sort-button" type="button" data-field="gpHour">GP/hr</button></th>
      </tr></thead>
      <tbody id="${id}-body"></tbody>
    </table>
  `;
}

function renderShellHtml(): string {
  return `
    <div id="session-root" class="session-panel">
      <div class="session-views" role="group" aria-label="Activity view">
        <button class="session-view is-active" type="button" data-view="run" aria-pressed="true">This Session</button>
        <button class="session-view" type="button" data-view="daily" aria-pressed="false">Daily History</button>
      </div>
      <div id="session-day-row" class="session-day-row" hidden>
        <label for="session-day">Day</label>
        <select id="session-day"></select>
      </div>
      <div class="session-meta">
        <div id="session-started-row"><strong>Started:</strong> <span id="session-started">—</span></div>
        <div id="session-status-row"><strong>Status:</strong> <span id="session-status">Waiting for a gain</span></div>
        <div><strong>Active time:</strong> <span id="session-active-time">00:00:00</span></div>
        <div class="session-active-note">Pauses after 30 seconds without an item gain.</div>
      </div>
      <div id="session-items-title" class="session-section-title">Active Session</div>
      <div class="session-totals">
        <div>Total value: <span id="session-total-value" class="session-total-value">0</span></div>
        <div class="session-total-gp">Total GP/hr: <span id="session-total-gp-hour">0</span></div>
      </div>
      <div id="session-run-note" class="session-section-note">Starts a new session after 30 minutes without an item gain.</div>
      ${renderItemTable("session-items", "Nothing tracked in this session.")}
      <div id="session-today-section" class="session-today-section">
        <div class="session-section-title">Daily Summary:</div>
        <div class="session-totals">
          <div>Total value: <span id="session-today-total-value" class="session-total-value">0</span></div>
          <div class="session-total-time"><strong>Total active time:</strong> <span id="session-today-active-time">00:00:00</span></div>
        </div>
        ${renderItemTable("session-today-items", "Nothing tracked today.")}
      </div>
    </div>
  `;
}

// Resolve missing or expired prices for the visible session or history day.
async function ensurePrices(): Promise<void> {
  const summary = view === "run" ? getDay(dayKey(Date.now())) : getShown();
  const items = Object.values(summary.items);
  for (const item of items) await ensurePriceForItem(item.displayName);
}

// Share a single outstanding request between the editor and session tables.
async function ensurePriceForItem(item: string): Promise<void> {
  if (isCoinsItem(item) || getCachedPrice(item) !== undefined) return;
  const priceId = getPriceId(item);
  const pending = pendingPrices.get(priceId);
  if (pending) return pending;
  const request = fetchAndSavePrice(item, priceId);
  pendingPrices.set(priceId, request);
  return request;
}

// Merge on writes so a pending request retains prices saved by another window.
async function fetchAndSavePrice(item: string, priceId: string): Promise<void> {
  try {
    const price = await fetchItemPrice(item).catch(() => null);
    priceCache = loadPriceCache();
    priceCache[priceId] = { price, checkedAt: Date.now() };
    try {
      localStorage.setItem(priceCacheId, JSON.stringify(priceCache));
    } catch (error) {
      console.warn("Price cache save failed", error);
    }
  } finally {
    pendingPrices.delete(priceId);
    refreshSession();
  }
}

// Resolve editor prices through the same cache and pending requests as the tables.
export async function getPrice(item: string): Promise<number | null> {
  const cached = getCachedPrice(item);
  if (cached !== undefined) return cached;
  await ensurePriceForItem(item);
  return getCachedPrice(item) ?? null;
}

// Look up the latest GE price by canonical item name.
async function fetchItemPrice(item: string): Promise<number | null> {
  if (isCoinsItem(item)) return 1;
  const params = new URLSearchParams({ name: toWikiPriceName(item) });
  const response = await fetch(
    "https://api.weirdgloop.org/exchange/history/rs/latest?" + params.toString(),
  );
  if (!response.ok) return null;
  const json = await response.json() as LatestResponse;
  const first = Object.values(json)[0];
  return typeof first?.price === "number" ? first.price : null;
}

// Returns undefined for missing or expired entries and null when a lookup produced no price.
export function getCachedPrice(item: string): number | null | undefined {
  if (isCoinsItem(item)) return 1;
  const entry = priceCache[getPriceId(item)];
  if (!entry || Date.now() - entry.checkedAt >= priceCacheDurationMs) return undefined;
  nextPriceExpiry = Math.min(nextPriceExpiry, entry.checkedAt + priceCacheDurationMs);
  return entry.price;
}

// Read persisted prices at startup, on external changes and before merging writes.
function loadPriceCache(): Record<string, CacheItem> {
  const raw = localStorage.getItem(priceCacheId);
  if (!raw) return {};
  try {
    return JSON.parse(raw) as Record<string, CacheItem>;
  } catch {
    return {};
  }
}

function cleanItemNameForPrice(item: string): string {
  return item.replace(/^﴾♦﴿\s*/, "").toLowerCase().replace(/\s+/g, " ").trim();
}

function getPriceId(item: string): string {
  return cleanItemNameForPrice(item);
}

function toWikiPriceName(item: string): string {
  const cleaned = cleanItemNameForPrice(item);
  return cleaned ? (cleaned.charAt(0).toUpperCase() + cleaned.slice(1)).replace(/\s+/g, "_") : "";
}

function isCoinsItem(item: string): boolean {
  const cleaned = cleanItemNameForPrice(item);
  return cleaned === "coin" || cleaned === "coins";
}

function loadActivity(): Activity {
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

function parseActivity(value: unknown): Activity | null {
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
function saveActivity(): void {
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

// Display a duration in hours, minutes and seconds without wrapping at midnight.
export function formatElapsed(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  return [
    Math.floor(seconds / 3600),
    Math.floor((seconds % 3600) / 60),
    seconds % 60,
  ].map((part) => String(part).padStart(2, "0")).join(":");
}

// Round hourly item rates for display only.
export function formatPerHour(value: number): string {
  return Number.isFinite(value) && value > 0 ? Math.round(value).toLocaleString() : "0";
}

function formatPriceValue(price: number | null | undefined, value: number | null): string {
  if (price === undefined) return "...";
  return price === null || value === null ? "—" : formatGp(value);
}

function formatGpPerHour(value: number | null): string {
  return value === null || !Number.isFinite(value) ? "—" : formatGp(value);
}

export function formatGp(value: number): string {
  const rounded = Math.round(value);
  if (rounded >= 1_000_000_000) return trimDecimal(rounded / 1_000_000_000) + "b";
  if (rounded >= 1_000_000) return trimDecimal(rounded / 1_000_000) + "m";
  if (rounded >= 10_000) return trimDecimal(rounded / 1_000) + "k";
  return rounded.toLocaleString();
}

function trimDecimal(value: number): string {
  return value.toFixed(1).replace(/\.0$/, "");
}

function titleCase(value: string): string {
  return value.replace(/(^|[\s-])([a-z])/g, (_match, prefix, char) =>
    prefix + char.toUpperCase());
}

function roundCsv(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function escapeCsv(value: string | number): string {
  const text = String(value);
  return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

function setText(doc: Document, id: string, value: string): void {
  const element = doc.getElementById(id);
  if (element && element.textContent !== value) element.textContent = value;
}
