// Render the session popup and own its selection, sort order and refresh state.
import { getItemMetrics, getTotal } from "../session/rates";
import { dayKey, type Summary } from "../session/history";
import {
  onSessionChange, getSessionStatus, currentActiveMs, currentSummary, sessionStartedAt,
  getHistoryRevision, savedDates, hasDay, getDay,
} from "../session/sessionTracker";
import { ensurePriceForItem, onPriceChange, pricesDue, resetPriceExpiry } from "../pricing/gePrices";
import { formatElapsed, formatGp, formatGpPerHour, formatPerHour, formatPriceValue, titleCase } from "../session/formatting";
import "./session.css";

type View = "run" | "daily";
type SortField = "item" | "count" | "perHour" | "value" | "gpHour";
type SortTable = "run" | "today" | "daily";
type Sort = { field: SortField; direction: "asc" | "desc" };

let sessionRoot: HTMLElement | null = null;
let renderedRevision = -1;
let renderedActiveMs = -1;
let view: View = "run";
let selectedDay = dayKey(Date.now());
let followToday = true;
const itemNames = new Intl.Collator(undefined, { sensitivity: "base" });
const sorts: Partial<Record<SortTable, Sort>> = {};

onPriceChange(refreshSession);
onSessionChange(refreshSession);

// Reuse the popup shell when switching back to the Session page.
export function mountSession(host: HTMLElement): void {
  if (sessionRoot?.parentElement !== host) {
    host.innerHTML = renderShellHtml();
    sessionRoot = host.querySelector("#session-root");
    renderedRevision = -1;
    bindSessionEvents(sessionRoot);
  }

  void ensurePrices();
  refreshSession();
}

// Resolve the selected date or current run for display.
function getShown(): Summary {
  if (view === "daily") {
    if (followToday) selectedDay = dayKey(Date.now());
    if (selectedDay !== dayKey(Date.now()) && !hasDay(selectedDay)) {
      selectedDay = dayKey(Date.now());
      followToday = true;
    }
    return getDay(selectedDay);
  }
  return currentSummary();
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
  const activeMs = live ? currentActiveMs(now) : 0;
  const pricesExpired = pricesDue(now);
  const timeOnly = reason === "tick" && renderedRevision === getHistoryRevision() && !pricesExpired;
  if (timeOnly && activeMs === renderedActiveMs) return;
  if (pricesExpired) void ensurePrices();
  renderedActiveMs = activeMs;
  resetPriceExpiry();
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

// Bind navigation and sorting once per popup shell.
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
  if (renderedRevision !== getHistoryRevision()) {
    renderedRevision = getHistoryRevision();
    const options = Array.from(new Set([today, ...savedDates()])).sort().reverse();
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

  const startedAt = sessionStartedAt();
  const started = view === "run" && startedAt !== undefined
    ? new Date(startedAt).toLocaleTimeString("en-US", { hour12: false })
    : "—";
  const status = view === "daily"
    ? selectedDay === today ? "Today" : "Complete"
    : getSessionStatus() === "running" ? "Active"
    : startedAt !== undefined ? "Idle" : "Waiting for a gain";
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

// Format a local date key for the day selector.
function formatDate(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

// Item timers overlap, so total GP/hr uses the full summary's active time.
function updateTotals(doc: Document, summary: Summary): void {
  const total = getTotal(summary);
  setText(doc, "session-total-value", total.loading ? "..." : formatGp(total.value));
  setText(doc, "session-total-gp-hour", total.loading ? "..." : total.gpHour !== null ? formatGp(total.gpHour) : "—");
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
    // Select the numeric value for the active session sort column.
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

// Create the session controls and both item tables.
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

// Replace a label only if the formatted value changed.
function setText(doc: Document, id: string, value: string): void {
  const element = doc.getElementById(id);
  if (element && element.textContent !== value) element.textContent = value;
}
